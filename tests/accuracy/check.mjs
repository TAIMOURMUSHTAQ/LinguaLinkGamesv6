// ACCURACY CHECKER: how well do the voice games recognise real people?
//
// Takes the ZIPs made by the internal voice recorder (lab/record.html) and plays every speaker's
// recordings through Chrome's microphone into exactly the code the games use (the real Mic class and
// Hold the Sound's sound checks, kit/sustain.js). For every module it measures:
//   - recognition: how much of a held target sound counts as right;
//   - holds: does a steady 8 s recording complete a 5 s practice, and with how many false breaks;
//   - false acceptance: how much of every other sound (and the decoys: maaa, shhh, fff, whisper,
//     talking, the room) wrongly counts.
// Each speaker is checked twice: "fresh" (a first practice, before the game knows the voice) and
// "learned" (after the game learnt the speaker's own A, E, O and U, as it does in play).
//
// Usage: start the server (npm start), then
//   node tests/accuracy/check.mjs voices_S01_2026-12-01.zip voices_S02_....zip [folder ...]
//   options: --base http://localhost:8080   --out tests/accuracy/out   --parallel 2   --only S01
// Recordings never leave this computer. The report (no audio) is written to the out folder.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, rmSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "../e2e/cdp.mjs";
import { readZip, parseWav, resample, analyse, PASS } from "./lib.mjs";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf("--" + name); if (i < 0) return dflt; const v = args[i + 1]; args.splice(i, 2); return v; };
const BASE = opt("base", "http://localhost:8080").replace(/\/$/, "");
const OUT = opt("out", fileURLToPath(new URL("./out/", import.meta.url)));
// one speaker at a time by default: the recordings play in real time and a busy computer drops frames
const PARALLEL = Math.max(1, +opt("parallel", "1") || 1);
const ONLY = opt("only", null);
mkdirSync(OUT, { recursive: true });
if (!args.length) { console.log("Usage: node tests/accuracy/check.mjs <recorder ZIPs or folders> [--parallel 2] [--only S01]"); process.exit(1); }

// ---------- read the recordings ----------
function loadInput(path) {
  const files = {};
  if (statSync(path).isDirectory()) for (const f of readdirSync(path)) files[f] = readFileSync(join(path, f));
  else Object.assign(files, readZip(readFileSync(path)));
  const man = files["manifest.json"] ? JSON.parse(files["manifest.json"].toString("utf8")) : null;
  if (!man) throw new Error(`${path}: no manifest.json (record with lab/record.html)`);
  return man.clips.filter((c) => files[c.file]).map((c) => ({ ...c, kind: c.kind || (c.sound === "room" ? "room" : "sound"), pcm: resample(parseWav(files[c.file]), 48000) }));
}
const speakers = {};
for (const p of args) for (const c of loadInput(p)) (speakers[c.code] ||= []).push(c);
const codes = Object.keys(speakers).filter((c) => !ONLY || c === ONLY).sort();
if (!codes.length) { console.log("No speakers found."); process.exit(1); }
console.log(`${codes.length} speaker(s): ${codes.join(", ")}`);

// ---------- one speaker: build the recording, play it through the game's code ----------
const SR = 48000;
let seed = 3;
const faint = (sec) => Float32Array.from({ length: Math.round(sec * SR) }, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed / 4294967296 - 0.5) * 0.0006; });
function timeline(clips) {
  const room = clips.find((c) => c.sound === "room");
  const gap = (sec) => (room ? room.pcm.subarray(0, Math.min(room.pcm.length, Math.round(sec * SR))) : faint(sec));
  const sounds = clips.filter((c) => c.kind === "sound");
  const takeOf = (s, t) => sounds.find((c) => c.sound === s && c.take === t);
  // evaluated: the second take of each sound (the first if there is only one), every decoy, the room
  const evalClips = [...new Set(sounds.map((c) => c.sound))].map((s) => takeOf(s, 2) || takeOf(s, 1))
    .concat(clips.filter((c) => c.kind === "decoy"), room ? [room] : []);
  // learnt from: the first take of A, E (see), O and U, as a first practice would
  const learnClips = [["aah", "a"], ["eee", "e"], ["ooo", "o"], ["uuu", "u"]].map(([s, m]) => takeOf(s, 1) && { clip: takeOf(s, 1), module: m }).filter(Boolean);
  const parts = [], segs = []; let t = 0;
  const add = (pcm, seg) => { if (seg) segs.push({ ...seg, from: t, to: t + pcm.length / SR }); parts.push(pcm); t += pcm.length / SR; };
  add(room ? room.pcm : faint(4));                    // the room first: the microphone learns its level
  add(faint(2));
  for (const c of evalClips) { add(c.pcm, { phase: "fresh", sound: c.sound, kind: c.kind, file: c.file }); add(gap(1.5)); }
  for (const l of learnClips) { add(l.clip.pcm, { phase: "learn", sound: l.clip.sound, module: l.module, file: l.clip.file }); add(gap(1.5)); }
  for (const c of evalClips) { add(c.pcm, { phase: "learned", sound: c.sound, kind: c.kind, file: c.file }); add(gap(1.5)); }
  const pcm = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0;
  for (const p of parts) { pcm.set(p, o); o += p.length; }
  return { pcm, segs, total: t };
}
function wav16(pcm) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767), 44 + i * 2);
  return b;
}

// In the page: the real Mic (with the game's own settings), every module's sound check and hold meter.
const PAGE = (segs, total) => `(async () => {
  const { Mic } = await import('./js/kit/mic.js');
  const S = await import('./js/kit/sustain.js');
  const game = (await import('./js/games/sustain.js')).default;
  const mic = new Mic(game.mic);
  await mic.start();
  const t0 = performance.now();
  await mic.calibrateFloor(1.5);
  const segs = ${JSON.stringify(segs)};
  const MODS = ['a', 'e', 'o', 'u', 'm', 's', 'h'];
  const out = segs.map((s) => ({ ...s, mods: {} }));
  let si = -1, state = null, learner = null, last = performance.now();
  const startSeg = (i) => {
    const seg = segs[i];
    if (seg.phase === 'learn') { learner = S.makeLearner(seg.module); state = null; return; }
    learner = null;
    state = {};
    for (const m of MODS) state[m] = { st: {}, meter: new S.HoldMeter(5, 2.5), n: { right: 0, wrong: 0, unsure: 0, silent: 0 }, nHeld: { right: 0, wrong: 0, unsure: 0, silent: 0 }, started: false };
  };
  const endSeg = (i) => {
    if (!state) { out[i].learnt = learner && learner.done ? learner.done : null; return; }
    for (const m of MODS) { const s = state[m], sum = s.meter.summary(); out[i].mods[m] = { ...s.n, held: s.nHeld, progress: Math.round(s.meter.progress * 10) / 10, completed: sum.completed, breaks: sum.voice_breaks, longest: sum.longest_hold_sec }; }
  };
  await new Promise((res) => {
    const iv = setInterval(() => {
      // the real time since the last frame (a busy computer runs frames late; none of it may be lost)
      const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
      const t = (now - t0) / 1000;
      mic.update(dt);
      const i = segs.findIndex((s) => t >= s.from && t < s.to);
      if (i !== si) { if (si >= 0) endSeg(si); si = i; if (i >= 0) startSeg(i); }
      if (i >= 0) {
        const seg = segs[i];
        if (learner) { const d = learner.step(mic, dt); if (d) learner.done = d; }
        else for (const m of MODS) {
          const s = state[m];
          let h = S.hearSound(m, mic, s.st, dt);
          // H: as in the game, a hold starts only right after the breath
          if (m === 'h' && !s.meter.holding && h === 'right' && !S.breathBefore(s.st)) h = 'unsure';
          s.meter.update(dt, h);
          // frames counted inside the clip only (the start and end of a recording are left out)
          if (t > seg.from + 0.6 && t < seg.to - 0.2) s.n[h]++;
          // H: the breath comes first, so its recognition is measured from the start of the "aaa" hold
          if (s.meter.holding) s.started = true;
          // (and only until the practice is complete: after that, "aaa" without a new breath is not a start)
          if (s.started && !s.meter.done && t < seg.to - 0.2) s.nHeld[h]++;
        }
      }
      if (t > ${total.toFixed(2)}) { if (si >= 0) endSeg(si); clearInterval(iv); mic.stop(); window.__acc = out; res(); }
    }, 16);
  });
})(); 1`;

async function checkSpeaker(code) {
  const clips = speakers[code];
  const tl = timeline(clips);
  const dir = join(OUT, "work"); mkdirSync(dir, { recursive: true });
  const file = join(dir, `${code}.wav`); writeFileSync(file, wav16(tl.pcm));
  const profile = join(dir, `profile-${code}`);
  const pg = await launch({ profile, extraArgs: [`--use-file-for-fake-audio-capture=${file}`] });
  try {
    await pg.init();
    await pg.goto(`${BASE}/index.html?mode=sensors&splash=0&music=0`);
    await pg.waitFor("window.LinguaLinkPlay", 20000);
    await pg.eval("window.__acc = null; 1");
    await pg.eval(PAGE(tl.segs, tl.total));
    const ms = await pg.waitFor("Array.isArray(window.__acc)", (tl.total + 60) * 1000);
    if (ms < 0) throw new Error("the page did not finish");
    const segs = await pg.eval("window.__acc");
    const errs = pg.errors ? pg.errors(0) : [];
    return { code, meta: clips[0], segs, errors: errs };
  } finally {
    pg.close(); await sleep(800);
    try { rmSync(profile, { recursive: true, force: true }); rmSync(file, { force: true }); } catch {}
  }
}

const results = [];
const queue = [...codes];
async function worker() {
  while (queue.length) {
    const code = queue.shift();
    const t0 = Date.now();
    console.log(`checking ${code} ...`);
    try { const r = await checkSpeaker(code); results.push(r); console.log(`  ${code} done in ${Math.round((Date.now() - t0) / 1000)} s`); }
    catch (e) { console.log(`  ${code} FAILED: ${e.message}`); results.push({ code, error: e.message }); }
  }
}
await Promise.all(Array.from({ length: Math.min(PARALLEL, codes.length) }, worker));

const report = analyse(results);
const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
writeFileSync(join(OUT, `accuracy-${stamp}.json`), JSON.stringify({ results: results.map((r) => ({ ...r, meta: r.meta && { ...r.meta, pcm: undefined } })), report: report.data }, null, 1));
writeFileSync(join(OUT, `accuracy-${stamp}.md`), report.markdown);
console.log("\n" + report.text);
console.log(`\nReport: ${join(OUT, `accuracy-${stamp}.md`)}`);
process.exit(0);
