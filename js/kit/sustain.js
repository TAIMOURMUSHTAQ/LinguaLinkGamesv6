// HOLD THE SOUND: the rules, kept apart from the drawing so they can be tested.
//
// Seven modules, one sound each: A "aaa", E "eee", O "ooo", U "uuu", M "mmm" (lips closed), S "sss",
// H "haaa" (a breath, then "aaa"). Each module has 4 levels: hold the sound 5, 10, 15 or 20 seconds.
// Halfway is a checkpoint. Before it, a break sends the hold back to 0; after it, back to the
// checkpoint only, and the second half must be held again in one go.
// A level opens after 3 successful practices of the level before. Failed practices are counted
// separately and never count towards the 3.
// The numbers go to the therapist (LinguaLink360) only. The patient sees pictures and practice dots.
import { load, save } from "./storage.js";
import { profileKey } from "./voiceprofile.js";
import { learnVowel, vowelDistances } from "./vowel.js";
import { learnPrint } from "./vowelcheck.js";

export const MODULES = [
  { id: "a", sound: "aah", letter: "A", emoji: "🎈", color: "#ff7aa2", sky: ["#9ad7ff", "#fde2c8"] },
  { id: "e", sound: "eee", letter: "E", emoji: "🪁", color: "#ffc94a", sky: ["#8fd3ff", "#e6f7ff"] },
  { id: "o", sound: "ooo", letter: "O", emoji: "🫧", color: "#7ab8ff", sky: ["#6ec6ff", "#d7f0ff"] },
  { id: "u", sound: "uuu", letter: "U", emoji: "🌙", color: "#c49bff", sky: ["#1d2b53", "#5b4b8a"] },
  { id: "m", sound: "mmm", letter: "M", emoji: "🐝", color: "#ffb703", sky: ["#bde0fe", "#fff1c1"] },
  { id: "s", sound: "sss", letter: "S", emoji: "🐍", color: "#52b788", sky: ["#b7e4c7", "#fefae0"] },
  { id: "h", sound: "haa", letter: "H", emoji: "🌬️", color: "#90e0ef", sky: ["#a2d2ff", "#f1faee"] },
];
export const MODULE_IDS = MODULES.map((m) => m.id);
export const moduleById = (id) => MODULES.find((m) => m.id === id) || MODULES[0];

// The modules offered: the therapist's assigned ones (config.sustainModules), else all seven.
export function offeredModules(config = {}) {
  return config.sustainModules && config.sustainModules.length ? config.sustainModules : MODULE_IDS;
}
// The module being practised: the therapist's (config.sustainModule), else the one last chosen on
// the map (if it is offered), else the first offered.
export function currentModule(config = {}) {
  if (MODULE_IDS.includes(config.sustainModule)) return config.sustainModule;
  const offered = offeredModules(config), saved = load("sustainModule", null);
  return offered.includes(saved) ? saved : offered[0];
}
export function chooseModule(id) { if (MODULE_IDS.includes(id)) save("sustainModule", id); }

// The four levels: the hold, and the checkpoint at half of it.
export const LEVELS = [5, 10, 15, 20].map((sec, i) => ({
  name: `${sec} seconds`,
  goal: "",
  target: sec,
  checkpoint: sec / 2,
  settings: { target_sec: sec, checkpoint_sec: sec / 2 },
}));
export const PRACTICES_TO_PASS = 3;

// How long the sound may stop (or be another sound) before it counts as a break: a flicker is not one.
export const BREAK_GAP = 0.3;
// The right sound must be there this long before a hold starts, so a passing sound never starts one.
export const START_SEC = 0.2;
// A sound the check cannot name (neither right nor clearly another) keeps a started hold going, but
// not for longer than this without the right sound in between: then it is a break.
export const UNSURE_MAX = 2;

// ---------- the hold, with its checkpoint ----------
// Fed once per frame with what was heard: "right", "wrong", "unsure" or "silent".
export class HoldMeter {
  constructor(target, checkpoint = target / 2) {
    this.target = target;
    this.checkpoint = checkpoint;
    this.progress = 0;          // seconds of the level done (0..target)
    this.base = 0;              // where a break sends the hold back to: 0, or the checkpoint
    this.cpAt = null;           // time (s since the start) the checkpoint was reached
    this.done = false;
    this.holding = false;       // a hold is going on
    this.startT = 0;            // right sound so far before a hold starts
    this.gapT = 0;              // non-right time inside a hold
    this.unsureT = 0;           // unsure time since the last right moment
    this.run = 0;               // the current hold, seconds
    this.longest = 0;
    this.holds = [];            // every hold of 0.5 s or more
    this.breaks = 0; this.breaksBefore = 0; this.breaksAfter = 0;
    this.time = 0;
    this.rightT = 0; this.soundT = 0;   // time with the right sound, and with any sound
  }

  update(dt, heard) {
    if (this.done) return null;
    this.time += dt;
    if (heard !== "silent") this.soundT += dt;
    if (heard === "right") this.rightT += dt;
    let event = null;
    if (!this.holding) {
      this.startT = heard === "right" ? this.startT + dt : 0;
      if (this.startT >= START_SEC) { this.holding = true; this.run = this.startT; this.gapT = 0; this.unsureT = 0; this.progress = Math.min(this.target, this.progress + this.startT); event = "start"; }
    } else {
      const gap = heard === "silent" || heard === "wrong";
      if (heard === "right") { this.gapT = 0; this.unsureT = 0; }
      else if (gap) this.gapT += dt;
      else this.unsureT += dt;
      if (this.gapT > BREAK_GAP || this.unsureT > UNSURE_MAX) return this._break();
      this.run += dt;
      if (heard === "right" || heard === "unsure") this.progress = Math.min(this.target, this.progress + dt);
    }
    if (this.holding) this.longest = Math.max(this.longest, this.run);
    if (this.cpAt == null && this.progress >= this.checkpoint) { this.cpAt = this.time; this.base = this.checkpoint; event = "checkpoint"; }
    if (this.progress >= this.target - 1e-9) { this.done = true; this._endHold(); event = "done"; }
    return event;
  }

  _endHold() {
    if (this.run >= 0.5) this.holds.push(this.run);
    this.holding = false; this.run = 0; this.startT = 0; this.gapT = 0; this.unsureT = 0;
  }

  _break() {
    // the gap itself is not part of the hold
    this.run = Math.max(0, this.run - this.gapT);
    this._endHold();
    this.breaks++;
    if (this.cpAt == null) this.breaksBefore++; else this.breaksAfter++;
    this.progress = this.base;
    return "break";
  }

  summary() {
    const r1 = (x) => Math.round(x * 10) / 10;
    const holds = this.holding && this.run >= 0.5 ? [...this.holds, this.run] : this.holds;
    return {
      completed: this.done,
      longest_hold_sec: r1(this.longest),
      average_hold_sec: holds.length ? r1(holds.reduce((a, b) => a + b, 0) / holds.length) : 0,
      holds: holds.length,
      voice_breaks: this.breaks,
      breaks_before_checkpoint: this.breaksBefore,
      breaks_after_checkpoint: this.breaksAfter,
      checkpoint_reached: this.cpAt != null,
      time_to_checkpoint_sec: this.cpAt == null ? null : r1(this.cpAt),
      right_sound_pct: this.soundT ? Math.round((this.rightT / this.soundT) * 100) : 0,
    };
  }
}

// ---------- what is heard, per module ----------
// mic: the microphone (mic.js). st: the module's own state, kept between frames (learning, H breath).
// Returns "right", "wrong", "unsure" or "silent".
export const VOWEL_OF = { a: "aah", e: "eee", o: "ooo", u: "uuu", h: "aah" };
const OTHER_HOLD = 0.6;   // a sound clearly heard as another stays "another" for a moment

// S: an "sss" has its energy high, centred at about 5-8 kHz (measured: 5.7 kHz for an adult, 7.3 kHz
// for a child). A "shh" is centred at about 2.5-4.5 kHz, an "fff", a breath or a whisper lower still.
export const S_CENTRE = 4200, NOT_S_CENTRE = 3800;

// O and U sound alike: both are said with round lips. At some pitches (a woman's voice, about 200 Hz)
// both read between the textbook O and U, so the strict test says neither, although this speaker's O
// and U are clearly apart. So O and U are judged against each other: the target when it is clearly
// the closer of the two (and not near A, E or I), the partner when the partner is clearly closer.
const PAIR = { o: ["ooo", "uuu"], u: ["uuu", "ooo"] };
const PAIR_RIGHT = 0.15, PAIR_WRONG = 0.15, PAIR_REACH = 1.6;
// The distances the pair test uses: to the textbook vowels only. The microphone's own distances also use
// the patient's learnt vowels, and give a vowel not learnt yet a small penalty; for O against U that is
// unfair (found with the accuracy checker: once a woman's O was learnt, her U always read as O, so her U
// could never be learnt and her U counted in the O module).
export function pairDistances(mic) {
  if (mic && mic.formants) return vowelDistances(mic.formants.f1, mic.formants.f2, mic._type ?? 1, mic.periodic, null);
  return mic ? mic.vowelDist : null;
}
export function pairJudge(mod, dist) {
  const p = PAIR[mod];
  if (!p || !dist || dist[p[0]] == null || dist[p[1]] == null) return null;
  const [T, N] = p, dT = dist[T], dN = dist[N];
  const others = Math.min(...["aah", "ehh", "eee"].map((v) => (dist[v] == null ? Infinity : dist[v])));
  if (dT <= PAIR_REACH && dT < dN - PAIR_RIGHT && dT < others - 0.4) return "right";
  if (dN <= PAIR_REACH && dN < dT - PAIR_WRONG) return "wrong";
  return null;
}

export function hearSound(mod, mic, st, dt, lenience = 0.6) {
  if (!mic || mic.selfSound) return "silent";
  const sounding = mic.voiced || mic.speech || mic.vadSpeech;
  if (mod === "s") {
    const hs = mic.hissShape;
    if (mic.hiss && (!hs || hs.centre >= S_CENTRE)) return "right";
    if (!sounding) return "silent";
    if (mic.periodic) return "wrong";                   // a voice, not a hiss
    // a noise centred low: "shh", "fff", a breath or a whisper
    return hs && hs.centre < NOT_S_CENTRE ? "wrong" : "unsure";
  }
  const voice = !mic.hiss && sounding && mic.periodic;
  if (mod === "m") {
    if (!voice) return mic.hiss ? "wrong" : "silent";
    if (mic.isHum && mic.isHum()) return "right";
    // "maaa": the mouth opened into a vowel
    const vowel = ["aah", "ehh", "eee"].some((v) => mic.isClearVowel && mic.isClearVowel(v, 0.5));
    return vowel ? "wrong" : "unsure";
  }
  const target = VOWEL_OF[mod];
  if (mod === "h") {
    // the breath "h" (a sound with no pitch) must come just before the "aaa" starts. It must be one
    // unbroken breath: the first moment of any vowel also has no pitch yet (the pitch takes a moment to
    // be found), and that is shorter.
    if (sounding && !mic.periodic && !mic.hiss) { st.breathRun = (st.breathRun || 0) + dt; st.breathT = st.breathRun; st.breathAge = 0; }
    else { st.breathRun = 0; st.breathAge = (st.breathAge || 0) + dt; if (st.breathAge > 0.6) st.breathT = 0; }
  }
  if (!voice) { st.otherHold = Math.max(0, (st.otherHold || 0) - dt); return mic.hiss ? "wrong" : "silent"; }
  const pair = pairJudge(mod, pairDistances(mic));
  // O and U: the learnt fingerprint decides alone only when both O and U are learnt; with one learnt, its
  // nearest learnt vowel may be the other's sound, so the pair test must agree
  const tpl = mic.templates || {};
  const both = mod in PAIR && tpl[PAIR[mod][0]] && tpl[PAIR[mod][1]];
  // While the patient's own vowel is being learnt, the lenient test decides; for O and U the sound must
  // also be clearly the target rather than the partner, so a U is never learnt as an O (or the reverse).
  const pairNeeded = mod in PAIR;
  const right = st.learning ? mic.isVowel(target, 1) && (!pairNeeded || pair === "right")
    : !pairNeeded ? mic.isClearVowel(target, lenience)
    : both ? mic.isClearVowel(target, lenience)
    : (mic.isClearVowel(target, lenience) && pair !== "wrong") || pair === "right";
  if (right) { st.otherHold = 0; return "right"; }
  const partner = both ? mic.heardTemplate && mic.heardTemplate(0.5) === PAIR[mod][1] : pair === "wrong";
  const other = (mic.clearlyOtherThan ? mic.clearlyOtherThan(target) : false) || partner;
  if (other) st.otherHold = OTHER_HOLD; else st.otherHold = Math.max(0, (st.otherHold || 0) - dt);
  return other || st.otherHold > 0 ? "wrong" : "unsure";
}
// ---------- learning the patient's own vowel ----------
// The first time a module's vowel is held, LEARN_SEC of the patient's voice is collected and becomes
// their own vowel (resonances and fingerprint), used by the strict test from then on. Shared by the
// game and the accuracy checker (tests/accuracy), so both learn exactly the same way.
// save: optional {anchors(all), prints(templates)} to keep what was learnt (the game stores it).
export const LEARN_SEC = 1.6;
export function makeLearner(mod, save = {}) {
  const vowel = VOWEL_OF[mod];
  const lr = { samples: [], prints: [], lastPrint: null, voiceT: 0 };
  return {
    vowel,
    // one frame; returns null while learning, then {learnt, print} once
    step(mic, dt) {
      if (!vowel || !(mic.voiced || mic.speech) || !mic.periodic || mic.hiss) return null;
      if (mic.clearlyOtherThan && mic.clearlyOtherThan(vowel)) return null;
      // an O is learnt only from a sound clearly closer to O than to U (and the reverse)
      if ((mod === "o" || mod === "u") && pairJudge(mod, pairDistances(mic)) !== "right") return null;
      lr.voiceT += dt;
      if (mic.formants) lr.samples.push([mic.formants.f1, mic.formants.f2]);
      if (mic.lastPrint && mic.lastPrint !== lr.lastPrint) { lr.prints.push(mic.lastPrint); lr.lastPrint = mic.lastPrint; }
      if (lr.voiceT < LEARN_SEC) return null;
      const others = { ...(mic.personal || {}) };
      const anchor = learnVowel(vowel, lr.samples, others);
      if (anchor) { const all = { ...others, [vowel]: anchor }; mic.setAnchors(all); save.anchors && save.anchors(all); }
      const tpl = mic.setTemplates ? learnPrint(vowel, lr.prints, mic.templates) : null;
      if (tpl) { mic.setTemplates({ ...mic.templates, [vowel]: tpl }); save.prints && save.prints(mic.templates); }
      return { learnt: !!anchor, print: !!tpl };
    },
  };
}

// H: a hold may only start right after a breath (and again after every break).
export const BREATH_MIN = 0.15;
export function breathBefore(st) { return (st.breathT || 0) >= BREATH_MIN; }

// ---------- practice progress (per player and module) ----------
// {a: {levels: [{ok, fail}], last: ISO, log: [...]}} kept on this device. In LinguaLink360 the
// counts come from the server (config.sustainDone, sustainFails, sustainLast) so they follow the
// patient across devices; the device only adds this visit's practices to them.
const KEY = () => "sustain:" + profileKey();
const LOG_MAX = 40;
function blank() { return { levels: LEVELS.map(() => ({ ok: 0, fail: 0 })), last: null, log: [] }; }
export function getModuleProgress(mod, store = load(KEY(), {})) {
  const p = store[mod] || blank();
  while (p.levels.length < LEVELS.length) p.levels.push({ ok: 0, fail: 0 });
  return p;
}
export function recordPractice(mod, levelIndex, attempt, now = Date.now()) {
  const store = load(KEY(), {});
  const p = getModuleProgress(mod, store);
  const lv = p.levels[levelIndex];
  if (attempt.completed) lv.ok++; else lv.fail++;
  const before = p.last;
  p.last = new Date(now).toISOString();
  p.log = [{ at: p.last, level: levelIndex + 1, ...attempt }, ...(p.log || [])].slice(0, LOG_MAX);
  store[mod] = p;
  save(KEY(), store);
  return { ok: lv.ok, fail: lv.fail, previous: before };
}
export function forgetSustain() { save(KEY(), {}); }

// Counts for a level: the server's (when LinguaLink360 sends them for this module and level) plus this
// visit's, else the device's own.
export function levelCounts(mod, levelIndex, config = {}, store) {
  const own = getModuleProgress(mod, store).levels[levelIndex];
  const fromServer = config.sustainModule === mod && config.level === levelIndex + 1 && config.sustainDone != null;
  if (!fromServer) return { ok: own.ok, fail: own.fail };
  const visit = (config._sustainVisit && config._sustainVisit[`${mod}:${levelIndex}`]) || { ok: 0, fail: 0 };
  return { ok: (+config.sustainDone || 0) + visit.ok, fail: (+config.sustainFails || 0) + visit.fail };
}

// Is a level open? Level 1 always; then 3 successful practices of the level before. A therapist's
// level (config.level for this module) opens that level and those below it.
export function isLevelOpen(mod, levelIndex, config = {}, store) {
  if (levelIndex <= 0 || config.unlockAll) return true;
  if (config.sustainModule === mod && config.level && levelIndex + 1 <= config.level) return true;
  return levelCounts(mod, levelIndex - 1, config, store).ok >= PRACTICES_TO_PASS;
}

// Whole days since the last practice of this module (any level), or null for the first one.
export function daysSince(lastIso, now = Date.now()) {
  if (!lastIso) return null;
  const t = Date.parse(lastIso);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86400000)) : null;
}
