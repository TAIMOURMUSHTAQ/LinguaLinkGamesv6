// Browser test of Hold the Sound with the real microphone path: Chrome plays a generated recording
// into its fake microphone, and each module must count its own sound and not another.
// Usage: start the server (npm start), then: node tests/e2e/sustain.mjs [baseUrl]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./cdp.mjs";

const BASE = (process.argv[2] || process.env.BASE_URL || "http://localhost:8080").replace(/\/$/, "");
const OUT = fileURLToPath(new URL("./out/", import.meta.url));
mkdirSync(OUT, { recursive: true });
const ONLY = process.argv[3] || null;   // run one case by name
const checks = [];
const check = (name, pass, detail = "") => { checks.push({ name, pass: !!pass }); console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? " — " + detail : ""}`); };

const SR = 48000;
const F = { // a child's voice: pitch and the four resonances
  aah: [290, [1030, 1370, 3170, 4300]], eee: [290, [370, 3200, 3730, 4600]], ooo: [290, [620, 1100, 3180, 4300]],
  uuu: [290, [380, 950, 2900, 4100]], mmm: [290, [260, 1250, 2500, 3500]],
};
let seed = 11;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
function filt(x, formants, bws = [80, 100, 140, 200]) {
  formants.forEach((Fq, j) => {
    const bw = bws[j], r = Math.exp((-Math.PI * bw) / SR), c = 2 * r * Math.cos((2 * Math.PI * Fq) / SR), d = -r * r, g = 1 - c - d;
    let y1 = 0, y2 = 0; const y = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) { y[i] = g * x[i] + c * y1 + d * y2; y2 = y1; y1 = y[i]; }
    x = y;
  });
  return x;
}
const norm = (x, amp) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return x.map((v) => (v / (m || 1)) * amp); };
function pulses(f0, sec) {
  const n = Math.floor(sec * SR), x = new Float64Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { ph += (f0 * (1 + 0.015 * Math.sin(i / 2400))) / SR; if (ph >= 1) { ph -= 1; x[i] = 1; } }
  return x;
}
const vowel = (v, sec, amp = 0.25) => norm(filt(pulses(F[v][0], sec), F[v][1]), amp);
// a woman's O and U (about 210 Hz): the pitch where O and U were hardest to tell apart
const WOMAN = { ooo: [540, 950, 2700, 3700], uuu: [370, 950, 2700, 3700] };
const womanVowel = (v, sec, amp = 0.25) => norm(filt(pulses(210, sec), WOMAN[v]), amp);
// "shh": noise centred at about 3 kHz
const shh = (sec, amp = 0.12) => norm(filt(filt(noise(sec, 1), [2500, 4200], [1800, 2000]), [3350], [3000]), amp);
// a hum: the voice through a closed mouth, almost nothing above 600 Hz
function hum(sec, amp = 0.25) {
  let x = filt(pulses(F.mmm[0], sec), F.mmm[1], [60, 300, 400, 500]);
  for (let k = 0; k < 3; k++) { let p = 0; x = x.map((v) => (p = p + 0.08 * (v - p))); }   // low-pass
  return norm(x, amp);
}
const noise = (sec, amp) => Float64Array.from({ length: Math.floor(sec * SR) }, () => rnd() * amp);
function hiss(sec, amp = 0.15) { const x = noise(sec, 1); let p = 0; return x.map((v) => { const y = v - p; p = v; return y * amp; }); }
// a breath "h": noise shaped like the vowel that follows, no pitch
const breath = (sec, amp = 0.08) => norm(filt(noise(sec, 1), F.aah[1], [300, 300, 400, 500]), amp);
const cat = (...parts) => { const x = new Float64Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { x.set(p, o); o += p.length; } return x; };

function writeWav(name, list) {
  const count = list.reduce((a, p) => a + p.length, 0);
  const wav = Buffer.alloc(44 + count * 2);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + count * 2, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(count * 2, 40);
  let o = 44; for (const p of list) for (let i = 0; i < p.length; i++) { wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, p[i])) * 32767), o); o += 2; }
  const file = join(OUT, name); writeFileSync(file, wav); return file;
}

const SAMPLE = "{ p: r.game.meter.progress, holding: r.game.meter.holding, heard: r.game.heard, breaks: r.game.meter.breaks }";
async function practise(name, module, cycle, seconds = 24) {
  const file = writeWav(`sustain-${name}.wav`, [noise(6, 0.0006), ...Array.from({ length: 5 }, () => cycle())]);
  const pg = await launch({ profile: join(OUT, "profile-sustain-" + name), extraArgs: [`--use-file-for-fake-audio-capture=${file}`] });
  await pg.init();
  await pg.goto(`${BASE}/index.html?mode=sensors&unlock=1&splash=0&music=0&module=${module}&debug=1`);
  await pg.waitFor("window.LinguaLinkPlay && window.LinguaLinkPlay.games().length>0", 15000);
  await pg.eval("window.LinguaLinkPlay.launch('sustain', 0)");
  await pg.waitFor("!!document.querySelector('.ov-intro [data-act=start]')", 5000);
  const card = await pg.eval("document.querySelector('.ov-intro').innerText");
  await pg.click(".ov-intro [data-act=start]");
  await pg.waitFor("window.LinguaLinkPlay.runner().state==='play'", 15000);
  const before = pg.logs.length, out = [], t0 = Date.now();
  let result = null;
  while ((Date.now() - t0) / 1000 < seconds) {
    const st = await pg.eval(`(()=>{const r=window.LinguaLinkPlay.runner(); if (!r) return null; if (r.state!=='play') return { end: true, result: r.lastResult ? r.lastResult.metrics : null, completed: r.lastResult ? r.lastResult.completed : null, history: (JSON.parse(localStorage.getItem('llplay:history')||'[]')).filter(h=>h.game==='sustain').length, card: (document.querySelector('.ov-hold')||{}).innerText||'' }; return ${SAMPLE}; })()`);
    if (!st) break;
    if (st.end) { result = st; break; }
    out.push({ t: (Date.now() - t0) / 1000, ...st });
    await sleep(150);
  }
  if (!result) {   // not finished: stop it, as a grown-up would
    await pg.click("#ctl-stop").catch(() => {});
    await sleep(3000);
    result = await pg.eval("(()=>{const r=window.LinguaLinkPlay.runner(); return r && r.lastResult ? { result: r.lastResult.metrics, completed: r.lastResult.completed, card: (document.querySelector('.ov-hold')||{}).innerText||'' } : null })()");
  }
  if (name === "a-right") await pg.shot(OUT, "sustain-result");
  const errors = pg.errors(before);
  pg.close(); await sleep(800);
  const maxP = Math.max(0, ...out.map((s) => s.p));
  const heard = {}; for (const s of out) heard[s.heard] = (heard[s.heard] || 0) + 1;
  return { out, result, maxP, heard, errors, card };
}

const CASES = [
  // the right sound: the practice is completed
  ["a-right", "a", () => cat(vowel("aah", 7), noise(1, 0.0006)), true],
  ["e-right", "e", () => cat(vowel("eee", 7), noise(1, 0.0006)), true],
  ["o-right", "o", () => cat(vowel("ooo", 7), noise(1, 0.0006)), true],
  ["u-right", "u", () => cat(vowel("uuu", 7), noise(1, 0.0006)), true],
  ["m-right", "m", () => cat(hum(7), noise(1, 0.0006)), true],
  ["s-right", "s", () => cat(hiss(7), noise(1, 0.0006)), true],
  ["h-right", "h", () => cat(breath(0.35), vowel("aah", 7), noise(1, 0.0006)), true],
  // another sound: nothing moves
  ["e-wrong-aah", "e", () => cat(vowel("aah", 7), noise(1, 0.0006)), false],
  ["o-wrong-eee", "o", () => cat(vowel("eee", 7), noise(1, 0.0006)), false],
  ["m-wrong-aah", "m", () => cat(vowel("aah", 7), noise(1, 0.0006)), false],
  ["s-wrong-aah", "s", () => cat(vowel("aah", 7), noise(1, 0.0006)), false],
  ["a-wrong-hiss", "a", () => cat(hiss(7), noise(1, 0.0006)), false],
  ["h-no-breath", "h", () => cat(vowel("aah", 7), noise(1, 0.0006)), false],
  // 6.9 tuning: O and U told apart (also for a woman's voice), and "shh" is not "sss"
  ["o-woman", "o", () => cat(womanVowel("ooo", 7), noise(1, 0.0006)), true],
  ["u-woman", "u", () => cat(womanVowel("uuu", 7), noise(1, 0.0006)), true],
  ["o-wrong-uuu", "o", () => cat(vowel("uuu", 7), noise(1, 0.0006)), false],
  ["u-wrong-ooo", "u", () => cat(vowel("ooo", 7), noise(1, 0.0006)), false],
  ["o-woman-wrong-uuu", "o", () => cat(womanVowel("uuu", 7), noise(1, 0.0006)), false],
  ["s-wrong-shh", "s", () => cat(shh(7), noise(1, 0.0006)), false],
];

for (const [name, module, cycle, right] of CASES) {
  if (ONLY && name !== ONLY) continue;
  const r = await practise(name, module, cycle);
  const m = r.result && r.result.result;
  const detail = `completed ${r.result ? r.result.completed : "?"}, most progress ${r.maxP.toFixed(1)} s, heard ${JSON.stringify(r.heard)}, breaks ${m ? m.voice_breaks : "?"}`;
  if (right) check(`${name}: the module's own sound completes the practice`, r.result && r.result.completed === true, detail);
  else check(`${name}: another sound does not count`, r.maxP < 1 && r.result && r.result.completed === false, detail);
  check(`${name}: no script errors`, !r.errors.length, JSON.stringify(r.errors.slice(0, 3)));
  if (name === "a-right") {
    check("the level card has no instructions", !/How to play/i.test(r.card), JSON.stringify(r.card.slice(0, 120)));
    check("the patient's card shows no numbers", r.result && !/\d+\s*(s|sec|%)/.test(r.result.card.replace(/debug[\s\S]*/, "")), JSON.stringify((r.result && r.result.card || "").slice(0, 80)));
    check("the result is not kept in the device's history", r.result && !r.result.history, `history rows ${r.result && r.result.history}`);
    check("the result has the therapist's numbers", m && m.longest_hold_sec >= 4.5 && m.voice_breaks != null && m.level_successes === 1, JSON.stringify(m && { longest: m.longest_hold_sec, breaks: m.voice_breaks, ok: m.level_successes }));
  }
}
const passed = checks.filter((c) => c.pass).length;
console.log(`\n${passed}/${checks.length} Hold the Sound checks passed.`);
process.exit(0);
