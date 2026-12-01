// Version 6.9: Hold the Sound (seven modules, a checkpoint at half the hold, 3 successful practices
// per level, results for the therapist only), and no instructions or spoken prompts in any game.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.window = { localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } };

const S = await import("../js/kit/sustain.js");
const VP = await import("../js/kit/voiceprofile.js");
const game = (await import("../js/games/sustain.js")).default;
const { normalise } = await import("../js/kit/config.js");
const { GAMES, byId } = await import("../js/games/index.js");
const { setLang, t, gameText } = await import("../js/kit/i18n.js");
const audio = await import("../js/kit/audio.js");

beforeEach(() => { mem.clear(); VP.usePatient(null); });

// feed a meter: a list of [seconds, heard]
function feed(m, plan, dt = 0.05) {
  const events = [];
  for (const [sec, heard] of plan) for (let i = 0; i < Math.round(sec / dt); i++) { const e = m.update(dt, heard); if (e) events.push(e); }
  return events;
}

test("the hold: a break before the checkpoint goes back to 0, after it back to the checkpoint", () => {
  const m = new S.HoldMeter(5, 2.5);
  feed(m, [[2, "right"], [0.5, "silent"]]);
  assert.equal(m.progress, 0, "a break before 2.5 s: back to 0");
  assert.equal(m.breaks, 1); assert.equal(m.breaksBefore, 1);
  feed(m, [[3, "right"]]);
  assert.ok(m.cpAt != null, "the checkpoint is reached");
  assert.ok(m.progress >= 2.5 && m.progress < 5);
  feed(m, [[0.5, "silent"]]);
  assert.equal(m.progress, 2.5, "a break after the checkpoint: back to 2.5, not 0");
  assert.equal(m.breaksAfter, 1);
  const ev = feed(m, [[2.7, "right"]]);
  assert.ok(m.done && ev.includes("done"), "the second half held in one go");
  const s = m.summary();
  assert.equal(s.voice_breaks, 2); assert.equal(s.breaks_before_checkpoint, 1); assert.equal(s.breaks_after_checkpoint, 1);
  assert.ok(s.longest_hold_sec >= 2.9 && s.longest_hold_sec <= 3.3, `longest ${s.longest_hold_sec}`);
  assert.equal(s.checkpoint_reached, true);
  assert.ok(s.time_to_checkpoint_sec > 2.5);
});

test("the hold: a flicker is not a break, a different sound is, and an unclear sound only for 2 s", () => {
  const m = new S.HoldMeter(10);
  feed(m, [[1, "right"], [0.2, "silent"], [1, "right"]]);
  assert.equal(m.breaks, 0, "0.2 s of silence is a flicker");
  feed(m, [[0.4, "wrong"]]);
  assert.equal(m.breaks, 1, "another sound for more than 0.3 s is a break");
  assert.equal(m.progress, 0);
  feed(m, [[1, "right"], [1.5, "unsure"], [1, "right"]]);
  assert.equal(m.breaks, 1, "an unclear moment inside a hold keeps it going");
  feed(m, [[2.5, "unsure"]]);
  assert.equal(m.breaks, 2, "but not for more than 2 s without the right sound");
  // a hold never starts on a passing sound, or on an unclear one
  const n = new S.HoldMeter(5);
  feed(n, [[0.1, "right"], [0.1, "silent"], [3, "unsure"]]);
  assert.equal(n.holding, false); assert.equal(n.progress, 0); assert.equal(n.breaks, 0, "no hold, no break");
});

test("the four levels: 5, 10, 15 and 20 seconds, the checkpoint at half", () => {
  assert.deepEqual(S.LEVELS.map((l) => [l.target, l.checkpoint]), [[5, 2.5], [10, 5], [15, 7.5], [20, 10]]);
  assert.deepEqual(S.MODULE_IDS, ["a", "e", "o", "u", "m", "s", "h"]);
  assert.equal(game.levels.length, 4);
});

// A scripted microphone for the sound checks
function mic(over = {}) {
  return { voiced: false, speech: false, periodic: false, hiss: false, selfSound: false, vadSpeech: false, templates: {}, personal: null,
    _vowel: null, _hum: false,
    isVowel(v) { return this._vowel === v; }, isClearVowel(v) { return this._vowel === v; },
    clearlyOtherThan(v) { return !!this._vowel && this._vowel !== v && !({ ooo: "uuu", uuu: "ooo" }[v] === this._vowel); },
    isHum() { return this._hum; }, setAnchors() {}, setTemplates(x) { this.templates = x || {}; }, ...over };
}
const voice = (m, vowel) => Object.assign(m, { voiced: true, speech: true, periodic: true, hiss: false, _vowel: vowel, _hum: false });
const hum = (m) => Object.assign(m, { voiced: true, speech: true, periodic: true, hiss: false, _vowel: null, _hum: true });
const hiss = (m) => Object.assign(m, { voiced: true, speech: true, periodic: false, hiss: true, _vowel: null, _hum: false });
const breath = (m) => Object.assign(m, { voiced: true, speech: true, periodic: false, hiss: false, _vowel: null, _hum: false });
const quiet = (m) => Object.assign(m, { voiced: false, speech: false, periodic: false, hiss: false, _vowel: null, _hum: false });

test("what counts for each module: vowels, the hum, the hiss", () => {
  const m = mic(), st = {};
  assert.equal(S.hearSound("a", voice(m, "aah"), st, 0.05), "right");
  assert.equal(S.hearSound("e", voice(m, "aah"), {}, 0.05), "wrong", "aaa in the E module");
  assert.equal(S.hearSound("e", voice(m, "eee"), {}, 0.05), "right", "E is eee");
  assert.equal(S.hearSound("o", voice(m, "uuu"), {}, 0.05), "unsure", "O and U are never held against each other");
  assert.equal(S.hearSound("m", hum(m), {}, 0.05), "right");
  assert.equal(S.hearSound("m", voice(m, "aah"), {}, 0.05), "wrong", "maaa: the mouth opened");
  assert.equal(S.hearSound("s", hiss(m), {}, 0.05), "right");
  assert.equal(S.hearSound("s", voice(m, "aah"), {}, 0.05), "wrong", "a voice is not a hiss");
  assert.equal(S.hearSound("a", hiss(m), {}, 0.05), "wrong", "a hiss is not aaa");
  assert.equal(S.hearSound("a", quiet(m), {}, 0.05), "silent");
  assert.equal(S.hearSound("a", Object.assign(voice(m, "aah"), { selfSound: true }), {}, 0.05), "silent", "the game's own sound is not heard");
  m.selfSound = false;
  // a clearly other vowel stays "wrong" for a moment
  const st2 = {};
  S.hearSound("e", voice(m, "ooo"), st2, 0.05);
  m.clearlyOtherThan = () => false;
  assert.equal(S.hearSound("e", voice(m, "zzz"), st2, 0.05), "wrong");
});

test("H: the breath must come just before the aaa", () => {
  const m = mic(), st = {};
  for (let i = 0; i < 2; i++) S.hearSound("h", breath(m), st, 0.05);
  S.hearSound("h", voice(m, "aah"), st, 0.05);
  assert.ok(!S.breathBefore(st), "0.1 s without pitch (the start of any vowel) is not a breath");
  for (let i = 0; i < 4; i++) S.hearSound("h", breath(m), st, 0.05);
  assert.ok(S.breathBefore(st), "0.2 s of breath");
  assert.equal(S.hearSound("h", voice(m, "aah"), st, 0.05), "right");
  for (let i = 0; i < 14; i++) S.hearSound("h", voice(m, "aah"), st, 0.05);
  assert.ok(!S.breathBefore(st), "the breath is forgotten after 0.6 s: a new hold needs a new h");
});

// The game with a scripted microphone
function makeCtx(over = {}) {
  const events = [];
  return {
    W: 1280, H: 720, level: game.levels[0], levelIndex: 0, mode: "sensors", tracker: null, time: 0, anim: 0, reduced: true,
    config: {}, keys: new Set(), pointer: { x: 0, y: 0, down: false }, variant: null,
    t: (k) => k, say() {}, sfx: new Proxy({}, { get: () => () => {} }), fx: { burst() {}, text() {} }, praise() {},
    event: (type, d) => events.push({ type, ...d }), events, setControls(c) { this.controls = c; },
    makeAdaptive: () => ({ step: 0, enabled: false, success() {}, miss() {}, scale: (v) => v, summary: () => ({}), changes: [] }),
    ...over,
  };
}
function play(g, ctx, sec, f) { for (let i = 0; i < sec * 20 && !g.done; i++) { ctx.time += 0.05; f(); g.update(0.05); } }

test("a practice: hold to the end, the celebration, then the result (for the therapist)", () => {
  const m = mic({ templates: { aah: [1] } });
  const ctx = makeCtx({ mic: m, config: { sustainModule: "a" } });
  const g = game.create(ctx); g.start();
  play(g, ctx, 1.5, () => voice(m, "aah"));
  play(g, ctx, 0.5, () => quiet(m));                  // a break before the checkpoint
  play(g, ctx, 12, () => voice(m, "aah"));
  assert.ok(g.done, "done after the celebration");
  const r = g.result();
  assert.equal(r.completed, true);
  assert.equal(r.metrics.module, "a"); assert.equal(r.metrics.sound, "aah");
  assert.equal(r.metrics.target_hold_sec, 5); assert.equal(r.metrics.checkpoint_sec, 2.5);
  assert.equal(r.metrics.voice_breaks, 1); assert.equal(r.metrics.breaks_before_checkpoint, 1);
  assert.ok(r.metrics.longest_hold_sec >= 4.9);
  assert.equal(r.metrics.level_successes, 1); assert.equal(r.metrics.level_failures, 0);
  assert.equal(r.metrics.days_since_last_practice, null, "the first practice");
  assert.deepEqual(r.summary, [], "nothing for the patient's eyes");
  assert.equal(g.result().metrics.level_successes, 1, "a practice is counted once");
  assert.deepEqual(g.patientCard(), { emoji: "🎈", done: 1, need: 3 });
  assert.ok(ctx.events.some((e) => e.type === "checkpoint") && ctx.events.some((e) => e.type === "practice_complete"));
});

test("Stop ends a practice as not completed; failures never count towards the 3", () => {
  const m = mic({ templates: { sss: [1] } });
  const ctx = makeCtx({ mic: m, config: { sustainModule: "s" } });
  const g = game.create(ctx); g.start();
  play(g, ctx, 2, () => hiss(m));
  ctx.controls.find((c) => c.id === "stop").onTap();
  assert.ok(g.done);
  const r = g.result();
  assert.equal(r.completed, false); assert.equal(r.metrics.stopped, true);
  assert.equal(r.metrics.level_successes, 0); assert.equal(r.metrics.level_failures, 1);
  assert.equal(S.isLevelOpen("s", 1, {}), false);
});

test("a level opens after 3 successful practices; the therapist's counts and level come first", () => {
  for (let i = 0; i < 2; i++) S.recordPractice("o", 0, { completed: true });
  S.recordPractice("o", 0, { completed: false });
  assert.equal(S.isLevelOpen("o", 1, {}), false, "2 successes and a failure");
  S.recordPractice("o", 0, { completed: true });
  assert.equal(S.isLevelOpen("o", 1, {}), true, "3 successes");
  assert.equal(S.isLevelOpen("e", 1, {}), false, "each module on its own");
  // LinguaLink360: the server's counts for this module and level (this device has none)
  const cfg = { sustainModule: "e", level: 1, sustainDone: 2, sustainFails: 4 };
  assert.deepEqual(S.levelCounts("e", 0, cfg), { ok: 2, fail: 4 });
  cfg._sustainVisit = { "e:0": { ok: 1, fail: 0 } };
  assert.deepEqual(S.levelCounts("e", 0, cfg), { ok: 3, fail: 4 }, "plus this visit's practices");
  assert.equal(S.isLevelOpen("e", 1, cfg), true);
  assert.equal(S.isLevelOpen("m", 2, { sustainModule: "m", level: 3 }), true, "the therapist's level is open");
  assert.equal(S.isLevelOpen("m", 3, { sustainModule: "m", level: 3 }), false);
  assert.equal(S.daysSince("2026-12-01T10:00:00Z", Date.parse("2026-12-04T09:00:00Z")), 2);
});

test("the module: the therapist's, else the one chosen, among the assigned ones", () => {
  assert.equal(S.currentModule({}), "a");
  S.chooseModule("m");
  assert.equal(S.currentModule({}), "m");
  assert.equal(S.currentModule({ sustainModules: ["o", "u"] }), "o", "m is not assigned");
  assert.equal(S.currentModule({ sustainModule: "h" }), "h");
  const cfg = normalise({ sustainModule: "X", sustainModules: "a, O ,zz", sustainDone: "2", sustainFails: "", sustainLast: "not a date" });
  assert.equal(cfg.sustainModule, null);
  assert.deepEqual(cfg.sustainModules, ["a", "o"]);
  assert.equal(cfg.sustainDone, 2); assert.equal(cfg.sustainFails, null); assert.equal(cfg.sustainLast, null);
});

test("Hold the Sound is registered, voice only, private, and in Urdu", () => {
  assert.ok(byId.sustain && GAMES.includes(byId.sustain));
  assert.equal(game.voiceOnly, true); assert.equal(game.privateResults, true);
  setLang("ur");
  for (const f of ["title", "focus", "input", "touch"]) assert.match(gameText(game, f), /[؀-ۿ]/, f);
  for (const k of ["sustainStop", "sustainGoodTry", "sustainDots", "sustainChoose", "snd_haa"]) assert.match(t(k), /[؀-ۿ]/, k);
  setLang("en");
});

test("no game speaks instructions any more", () => {
  assert.equal(audio.say("Say A"), undefined);
  assert.equal(audio.say.length, 0, "say() is a no-op");
});

test("O and U are judged against each other, also for a woman's voice (measured distances)", () => {
  const far = { aah: 2.5, ehh: 3, eee: 4 };
  // a woman's O and U read between the textbook ones (measured: O 0.81 / 2.49, U 0.94 / 0.75)
  assert.equal(S.pairJudge("o", { ooo: 0.81, uuu: 2.49, ...far }), "right");
  assert.equal(S.pairJudge("o", { ooo: 0.94, uuu: 0.75, ...far }), "wrong", "her U in the O module is a break");
  assert.equal(S.pairJudge("u", { ooo: 0.81, uuu: 2.49, ...far }), "wrong", "her O in the U module is a break");
  assert.equal(S.pairJudge("u", { ooo: 0.94, uuu: 0.75, ...far }), "right", "her U in the U module");
  assert.equal(S.pairJudge("u", { ooo: 0.85, uuu: 0.75, ...far }), null, "too close to call: unsure");
  assert.equal(S.pairJudge("o", { ooo: 0.9, uuu: 2.5, aah: 1.0, ehh: 3, eee: 4 }), null, "near A: not O by the pair test");
  assert.equal(S.pairJudge("a", { ooo: 1, uuu: 2 }), null, "only O and U");
  // in a module, through hearSound
  const m = mic();
  voice(m, "zzz"); m.clearlyOtherThan = () => false;
  m.vowelDist = { ooo: 0.94, uuu: 0.75, ...far };
  assert.equal(S.hearSound("o", m, {}, 0.05), "wrong");
  m.vowelDist = { ooo: 0.81, uuu: 2.49, ...far };
  assert.equal(S.hearSound("o", m, {}, 0.05), "right");
  assert.equal(S.hearSound("o", m, { learning: true }, 0.05), "unsure", "while learning, the lenient test decides (here: no)");
});

test("S: a hiss centred high is S; a shh, fff or whisper is a break", () => {
  const m = mic();
  hiss(m); m.hissShape = { ratio: 19, centre: 5780 };
  assert.equal(S.hearSound("s", m, {}, 0.05), "right");
  m.hissShape = { ratio: 2, centre: 4000 };
  assert.equal(S.hearSound("s", m, {}, 0.05), "unsure", "in between");
  breath(m); m.hissShape = { ratio: 0.07, centre: 2760 };
  assert.equal(S.hearSound("s", m, {}, 0.05), "wrong", "shh");
  m.hissShape = { ratio: 0, centre: 1200 };
  assert.equal(S.hearSound("s", m, {}, 0.05), "wrong", "a whisper");
});

test("the accuracy checker reads recorder ZIPs and WAVs, and judges against the pass marks", async () => {
  const L = await import("./accuracy/lib.mjs");
  const { deflateRawSync, crc32 } = await import("node:zlib");
  // a 16-bit WAV at 44.1 kHz
  const n = 441, b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(16384, 44 + i * 2);
  const pcm = L.parseWav(b);
  assert.equal(pcm.rate, 44100); assert.equal(pcm.length, n); assert.ok(Math.abs(pcm[3] - 0.5) < 1e-6);
  assert.equal(L.resample(pcm, 48000).length, 480, "10 ms at 48 kHz");
  // a ZIP with one stored and one deflated entry
  const entries = [["a.txt", Buffer.from("stored"), 0], ["b.txt", Buffer.from("deflated deflated deflated"), 8]];
  const local = [], central = []; let off = 0;
  for (const [name, data, method] of entries) {
    const body = method ? deflateRawSync(data) : data, nm = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(method, 8); h.writeUInt32LE(crc32(data), 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26);
    local.push(h, nm, body);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(method, 10); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(off, 42);
    central.push(c, nm); off += 30 + nm.length + body.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  const files = L.readZip(Buffer.concat([...local, cd, e]));
  assert.equal(files["a.txt"].toString(), "stored"); assert.equal(files["b.txt"].toString(), "deflated deflated deflated");
  // the report: a speaker whose O passes and whose U is taken for O
  const mods = (o) => Object.fromEntries(L.MODULES.map((m) => [m, { right: 0, wrong: 0, unsure: 0, silent: 100, progress: 0, completed: false, breaks: 0, longest: 0, ...(o[m] || {}) }]));
  const seg = (phase, sound, o, kind = "sound") => ({ phase, sound, kind, mods: mods(o) });
  const segs = [];
  for (const phase of ["fresh", "learned"]) segs.push(
    seg(phase, "ooo", { o: { right: 95, unsure: 5, silent: 0, completed: true, progress: 5, longest: 6 } }),
    seg(phase, "uuu", { o: { right: 40, silent: 60, progress: 3 }, u: { right: 98, silent: 2, completed: true, progress: 5 } }));
  const r = L.analyse([{ code: "S01", meta: { age_group: "18+", sex: "female" }, segs }]);
  assert.equal(r.data.modules.o.learned.recognised, 95);
  assert.match(r.data.modules.o.learned.verdict, /FAIL: .*false acceptance.*wrong sound held/, "U wrongly counts as O and holds to the checkpoint");
  assert.equal(r.data.modules.u.learned.verdict, "PASS");
  assert.equal(L.groupOf({ age_group: "7-12" }), "child"); assert.equal(L.groupOf({ age_group: "18+", sex: "female" }), "woman");
  assert.match(r.markdown, /\| O ooo \| learned \| 95% \|/);
});

test("a slow phone: the hold counts real seconds, not the engine's capped frame time", () => {
  const real = performance.now.bind(performance);
  let clock = 0;
  performance.now = () => clock;
  try {
    const m = mic({ templates: { aah: [1] } });
    const ctx = makeCtx({ mic: m, config: { sustainModule: "a" } });
    const g = game.create(ctx); g.start();
    // 10 frames a second: 0.1 s really passes each frame, the engine still gives 0.05 s
    for (let i = 0; i < 56 && !g.done; i++) { clock += 100; ctx.time += 0.05; voice(m, "aah"); g.update(0.05); }
    assert.ok(g.meter.done, `5 s held in 5.6 real seconds: ${g.meter.progress.toFixed(1)} s counted`);
  } finally { performance.now = real; }
});
