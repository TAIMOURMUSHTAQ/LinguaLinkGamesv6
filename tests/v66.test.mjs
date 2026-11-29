// Version 6.6: Level 0 (My Voice). The child makes each sound once; only numbers measured from the
// sounds are kept, per player, on the device; the voice games then use them.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.window = { localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } };

const VP = await import("../js/kit/voiceprofile.js");
const voice = await import("../js/games/voice.js");
const VC = await import("../js/kit/vowelcheck.js");
const pitch = await import("../js/games/pitch.js");
const { byId, GAMES, VOICE_START } = await import("../js/games/index.js");
const { STRING_TABLES, setLang, gameText, levelText, t } = await import("../js/kit/i18n.js");
const { describe } = await import("../js/kit/report.js");

function makeCtx(def, over = {}) {
  const events = [];
  return {
    W: 1280, H: 720, level: def.levels[0], levelIndex: 0, mode: "touch", mic: null, tracker: null, time: 0, anim: 0, reduced: true,
    config: {}, keys: new Set(), pointer: { x: 0, y: 0, down: false }, variant: null, faceBase: {},
    t: (k) => k, say() {}, sfx: new Proxy({}, { get: () => () => {} }), fx: { burst() {}, text() {} }, praise() {}, event: (type, d) => events.push({ type, ...d }), events, setControls() {},
    makeAdaptive: () => ({ step: 0, enabled: false, success() {}, miss() {}, scale: (v) => v, summary: () => ({}), changes: [] }),
    ...over,
  };
}

// A scripted microphone: `play(kind)` sets what the child is doing this frame.
function scriptedMic() {
  const m = {
    voiced: false, speech: false, periodic: false, hiss: false, pitchHz: null, humRatio: null, formants: null, lastPrint: null, print: null,
    level01: 0, selfSound: false, vadSpeech: false, templates: {}, personal: null,
    setTemplates(x) { this.templates = { ...(x || {}) }; }, setAnchors(a) { this.personal = a; },
    clearlyOtherThan() { return false; },
    silent() { Object.assign(this, { voiced: false, speech: false, periodic: false, hiss: false, pitchHz: null, humRatio: null, formants: null }); },
    // a vowel: a new fingerprint every frame, around its own centre
    vowel(k, f0 = 240) {
      const base = Array.from({ length: 12 }, (_, j) => Math.sin(k * 1.7 + j) * 3 + k);
      this.lastPrint = base.map((v) => v + (Math.random() - 0.5) * 0.2);
      Object.assign(this, { voiced: true, speech: true, periodic: true, hiss: false, pitchHz: f0, humRatio: 0.9, formants: { f1: 400 + k * 90, f2: 1000 + k * 300 }, level01: 0.4 });
    },
    hum() { Object.assign(this, { voiced: true, speech: true, periodic: true, hiss: false, pitchHz: 220, humRatio: 0.12, formants: null }); },
    hissing() { Object.assign(this, { voiced: false, speech: true, periodic: false, hiss: true, pitchHz: null }); },
    note(hz) { Object.assign(this, { voiced: true, speech: true, periodic: true, hiss: false, pitchHz: hz, humRatio: 0.9 }); },
  };
  return m;
}

beforeEach(() => { mem.clear(); VP.usePatient(null); });

test("Level 0: the profile keeps the child's notes, range, hum and hold (numbers only)", () => {
  const p = voice.buildProfile({ lowHz: [180, 182, 185, 190, 200], highHz: [300, 310, 320, 330, 340], speakHz: [240, 245, 250], holdSec: 6.27, steps: { mmm: "skipped" }, hum: [0.1, 0.1, 0.1, 0.1, 0.1], vowelHum: [0.9, 0.9, 0.9, 0.9, 0.9] }, 1000);
  assert.equal(p.done, true); assert.equal(p.at, 1000);
  assert.ok(p.pitch.lo < p.pitch.mid && p.pitch.mid < p.pitch.hi, "the middle note is between the low and the high one");
  assert.equal(p.holdSec, 6.3);
  assert.equal(p.humLimit, null, "the hum was skipped: no hum limit");
  const flat = voice.buildProfile({ lowHz: [240, 241], highHz: [242, 243], speakHz: [250] });
  assert.equal(flat.pitch.lo, null, "a high note no higher than the low one gives no range");
  assert.equal(flat.pitch.mid, 250, "the speaking note is the middle then");
  const none = voice.buildProfile({});
  assert.equal(none.pitch, null);
  assert.ok(!JSON.stringify(p).includes("audio"), "no audio in the profile");
});

test("Level 0: profiles per player, a patient reference is never stored as is", () => {
  assert.equal(VP.profileKey(), "device", "nobody chosen: the device's profile");
  const a = VP.addPlayer({ nick: "  Sunny <b>  ", avatar: "🐼" });
  assert.equal(a.nick, "Sunny b", "the nickname is cleaned and short");
  assert.equal(VP.profileKey(), a.id, "a new player is chosen");
  VP.saveVoice({ done: true, templates: {} });
  assert.ok(VP.warmupDone());
  VP.choosePlayer(null);
  assert.equal(VP.warmupDone(), false, "the device's profile is separate");
  VP.choosePlayer(a.id);
  VP.removePlayer(a.id);
  assert.equal(VP.getVoice(a.id), null, "removing a player removes their voice");
  VP.usePatient("PATIENT-00123");
  assert.ok(VP.isAutomatic());
  assert.match(VP.profileKey(), /^ref-[0-9a-z]+$/);
  assert.ok(!VP.profileKey().includes("00123"), "the reference itself is not in the key");
  assert.equal(VP.shortCode("PATIENT-00123"), VP.shortCode("PATIENT-00123"), "the same patient finds the same profile");
  assert.notEqual(VP.shortCode("PATIENT-00123"), VP.shortCode("PATIENT-00124"));
});

test("Level 0: suggested again after 4 weeks or after rounds keep getting stuck", () => {
  const now = Date.now();
  VP.saveVoice({ done: true, at: now - 5 * 86400000 });
  assert.equal(VP.refreshDue(VP.getVoice(), now), null);
  assert.equal(VP.profileAgeDays(VP.getVoice(), now), 5);
  VP.saveVoice({ done: true, at: now - 29 * 86400000 });
  assert.equal(VP.refreshDue(VP.getVoice(), now), "age");
  VP.saveVoice({ done: true, at: now });
  for (let i = 0; i < VP.MISSES_FOR_REFRESH; i++) VP.noteRound(false);
  assert.equal(VP.refreshDue(VP.getVoice(), now), "misses");
  VP.noteRound(true);
  assert.equal(VP.refreshDue(VP.getVoice(), now), null, "a finished round resets the count");
});

test("Level 0: the vowel games use the saved profile, and add vowels learnt later without replacing Level 0's", () => {
  VC.forgetVowels();
  assert.equal(VC.savedPrints(), null);
  const A = { mu: new Array(12).fill(1), sd: new Array(12).fill(0.3), n: 20 };
  const E = { mu: new Array(12).fill(5), sd: new Array(12).fill(0.3), n: 20 };
  VP.saveVoice({ done: true, templates: { aah: A }, anchors: { aah: { f1: 800 } }, humLimit: 0.3, steps: { mmm: "ok" } });
  assert.deepEqual(VC.savedPrints().aah, A, "the profile's A is used from the first round");
  assert.deepEqual(VC.savedVowels(), { aah: { f1: 800 } });
  assert.equal(VC.savedHum(), 0.3);
  VC.rememberPrints({ aah: E, ehh: E });
  assert.deepEqual(VP.getVoice().templates.aah, A, "Level 0's A is kept");
  assert.deepEqual(VP.getVoice().templates.ehh, E, "the E learnt in play is added");
});

test("Level 0: Voice Painter starts on the child's own middle note, with a range that fits their voice", () => {
  assert.equal(VP.pitchPlan(4), null, "no profile: the game's own voice check runs");
  VP.saveVoice({ done: true, pitch: { lo: 200, hi: 252, mid: 224 } });           // 4 semitones of voice
  const plan = VP.pitchPlan(6);
  assert.equal(plan.center, 224);
  assert.ok(plan.range < 6 && plan.range >= 2.5, `range ${plan.range}`);
  VP.saveVoice({ done: true, pitch: { lo: 150, hi: 400, mid: 245 } });
  assert.equal(VP.pitchPlan(4).range, 4, "a wide voice never makes the level's range bigger");
  const ctx = makeCtx(pitch.default, { mode: "sensors", mic: scriptedMic() });
  const g = pitch.default.create(ctx);
  assert.equal(g.phase, "ready", "no voice check: the profile is used");
  assert.equal(g.center, 245);
  assert.ok(ctx.events.some((e) => e.type === "voice_profile_used"));
});

test("Level 0: silence never moves on; the sound is said again, and only a grown-up skips", () => {
  let controls = [];
  const mic = scriptedMic();
  const ctx = makeCtx(voice.default, { mode: "sensors", mic, setControls: (l) => (controls = l) });
  const g = voice.default.create(ctx);
  g.start();
  for (let i = 0; i < 60 * 20; i++) g.update(0.05);
  assert.equal(g.i, 0, "still the first sound after a minute");
  assert.ok(ctx.events.filter((e) => e.type === "voice_step_reminder").length >= 5);
  controls.find((c) => c.id === "skip").onTap();
  for (let i = 0; i < 30; i++) g.update(0.05);
  assert.equal(g.i, 1, "Skip moves to the next sound");
  assert.equal(g.steps.aah, "skipped");
  controls.find((c) => c.id === "skipAll").onTap();
  assert.ok(g.done);
  assert.ok(VP.warmupDone(), "skipping Level 0 opens Level 1");
  assert.equal(VP.getVoice().skipped, true);
});

test("Level 0: a whole run learns every sound and saves one profile for all the voice games", () => {
  const mic = scriptedMic();
  const ctx = makeCtx(voice.default, { mode: "sensors", mic });
  const g = voice.default.create(ctx);
  g.start();
  const k = { aah: 0, ehh: 1, eee: 2, ooo: 3, uuu: 4 };
  let holdT = 0;
  for (let i = 0; i < 20 * 120 && !g.done; i++) {
    const s = voice.STEPS[Math.min(g.i, voice.STEPS.length - 1)];
    if (g.phase !== "listen") mic.silent();
    else if (s.kind === "vowel") mic.vowel(k[s.id]);
    else if (s.kind === "hum") mic.hum();
    else if (s.kind === "hiss") mic.hissing();
    else if (s.id === "low") mic.note(180);
    else if (s.id === "high") mic.note(330);
    else if (s.kind === "hold") { holdT += 0.05; if (holdT < 4) mic.vowel(0, 230); else mic.silent(); }
    g.update(0.05);
  }
  assert.ok(g.done, "finished");
  for (const s of voice.STEPS) assert.equal(g.steps[s.id], "ok", s.id);
  const p = VP.getVoice();
  assert.ok(p.done && !p.skipped);
  assert.deepEqual(Object.keys(p.templates).sort(), ["aah", "eee", "ehh", "ooo", "uuu"]);
  assert.ok(p.pitch.lo >= 170 && p.pitch.hi <= 340 && p.pitch.lo < p.pitch.hi);
  assert.ok(p.holdSec >= 3.5 && p.holdSec <= 4.5, `hold ${p.holdSec}`);
  assert.equal(p.hiss, true);
  const r = g.result();
  assert.equal(r.metrics.sounds_learnt, 10);
  assert.equal(r.metrics.stored, "features only, on this device");
  assert.ok(!("templates" in r.metrics), "the fingerprints stay on the device: not in the result sent out");
  assert.ok(describe({ game: "voice", metrics: r.metrics }).length >= 3);
});

test("Level 0: the high note must be higher than the low note (asked once more)", () => {
  const mic = scriptedMic();
  const ctx = makeCtx(voice.default, { mode: "sensors", mic });
  const g = voice.default.create(ctx);
  g.start();
  g.i = voice.STEPS.findIndex((s) => s.id === "low");     // straight to the low note (nothing heard yet)
  for (let i = 0; i < 80 && g.steps.low !== "ok"; i++) { mic.note(250); g.update(0.05); }
  for (let i = 0; i < 40; i++) { mic.silent(); g.update(0.05); }
  for (let i = 0; i < 40; i++) { mic.note(250); g.update(0.05); }        // the same note again
  assert.ok(ctx.events.some((e) => e.type === "voice_step_again" && e.sound === "high"), "asked for a higher note");
  assert.notEqual(g.steps.high, "ok");
});

test("Level 0 is reachable from the voice games but has no tile of its own; it is complete in Urdu", () => {
  assert.equal(byId.voice, VOICE_START);
  assert.ok(!GAMES.includes(VOICE_START), "no home tile");
  assert.deepEqual(VP.VOICE_GAMES, ["breeze", "glide", "pitch", "shapes", "garden"]);
  for (const k of Object.keys(STRING_TABLES.en).filter((k) => /^(v0_|whoPlaying|newPlayer|nickname|addPlayer|whoHint|guest|voiceProfiles|r_voice|voice\.)/.test(k))) assert.ok(STRING_TABLES.ur[k], `Urdu ${k}`);
  for (const s of voice.STEPS) assert.ok(STRING_TABLES.en["v0_say_" + s.id] && STRING_TABLES.ur["v0_say_" + s.id], s.id);
  setLang("ur");
  for (const f of ["title", "focus", "input", "touch"]) assert.match(gameText(VOICE_START, f), /[؀-ۿ]/, f);
  assert.match(levelText(VOICE_START, 0, "name"), /[؀-ۿ]/);
  setLang("en");
  assert.equal(t("voice.title"), "My Voice");
});

test("Air Letters and Finger Count: a character is never failed by a timer; it is shown again with more room", async () => {
  for (const name of ["letters", "numbers"]) {
    const def = (await import(`../js/games/${name}.js`)).default;
    let controls = [];
    const ctx = makeCtx(def, { mode: "sensors", tracker: { hands: [] }, setControls: (l) => (controls = l), config: { sound: false } });
    const g = def.create(ctx);
    g.start();
    for (let i = 0; i < 120 * 20; i++) g.update(0.05);          // two minutes with no hand
    assert.equal(g.i, 0, `${name}: still the first character`);
    assert.ok(!ctx.events.some((e) => e.type === "item_missed"), `${name}: nothing failed by time`);
    assert.ok(ctx.events.filter((e) => e.type === "item_reminder").length >= 4, `${name}: reminded`);
    controls.find((c) => c.id === "skip").onTap();
    assert.equal(g.i, 1, `${name}: Skip moves on`);
  }
});
