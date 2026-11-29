// LEVEL 0, MY VOICE: the voice games get to know the child's voice before Level 1.
// The child makes each sound once, with a friendly face showing the mouth shape: A, E, I, O and U
// held, a hum (M), a hiss (S), a low and a high note, and one long "aaa". Each sound needs about two
// seconds of the child's own voice. Nothing moves on by itself: the game waits, reminds, and only a
// grown-up's Skip passes a sound. Only numbers measured from the sounds are kept, on this device
// (kit/voiceprofile.js): no audio. Balloon Breeze, Sky Glide and Voice Painter then judge each sound
// against this child's own version of it, and Voice Painter starts on their own notes.
// Doing it once (from any voice game) completes Level 0 for all of them.
import { W, H, label, ring, rr, clamp, lerp, glow } from "../kit/draw.js";
import { motes, sparkle } from "../kit/scene.js";
import { clampScore } from "../kit/results.js";
import { learnPrint, VOWEL_LETTER } from "../kit/vowelcheck.js";
import { makeVowelAnchors, learnHumLimit } from "../kit/vowel.js";
import { getVoice, saveVoice } from "../kit/voiceprofile.js";
import { clearlyOtherByReference } from "../kit/vowelprint.js";

export const STEPS = [
  { id: "aah", kind: "vowel", chip: "A", color: "#ef476f" },
  { id: "ehh", kind: "vowel", chip: "E", color: "#ff9f1c" },
  { id: "eee", kind: "vowel", chip: "I", color: "#ffd166" },
  { id: "ooo", kind: "vowel", chip: "O", color: "#06d6a0" },
  { id: "uuu", kind: "vowel", chip: "U", color: "#4cc9f0" },
  { id: "mmm", kind: "hum", chip: "M", color: "#c77dff" },
  { id: "sss", kind: "hiss", chip: "S", color: "#90be6d" },
  { id: "low", kind: "pitch", chip: "🐻", color: "#8d6e63" },
  { id: "high", kind: "pitch", chip: "🐭", color: "#f78c6b" },
  { id: "long", kind: "hold", chip: "⏱", color: "#7c5cff" },
];
export const NEED_SEC = { vowel: 1.6, hum: 1.2, hiss: 1.0, pitch: 1.4 };
export const REMIND_SEC = 8;       // no progress for this long: say the sound again
const GOT_SEC = 1.0;               // the "got it" moment between sounds
const LONG_MAX = 20;               // the long "aaa" ends by itself at 20 s (it has been measured)
const LONG_GAP = 0.35;             // a gap longer than this ends the long "aaa"

const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : null; };

// The profile from what was heard. Pure (unit tested).
export function buildProfile({ templates = {}, formants = {}, hum = [], vowelHum = [], speakHz = [], lowHz = [], highHz = [], holdSec = 0, hiss = false, steps = {} }, now = Date.now()) {
  const lo = pct(lowHz, 0.2), hi = pct(highHz, 0.8), speak = med(speakHz);
  const rangeOk = lo && hi && hi > lo * 1.12;                          // at least two semitones apart
  const mid = rangeOk ? Math.sqrt(lo * hi) : speak;
  const anchors = makeVowelAnchors(formants);
  return {
    done: true, skipped: false, at: now, misses: 0,
    templates, anchors: anchors || null,
    humLimit: steps.mmm === "ok" ? learnHumLimit(hum, vowelHum) : null,
    pitch: mid ? { lo: rangeOk ? Math.round(lo) : null, hi: rangeOk ? Math.round(hi) : null, speak: speak ? Math.round(speak) : null, mid: Math.round(mid) } : null,
    holdSec: Math.round(holdSec * 10) / 10,
    hiss: !!hiss,
    steps,
  };
}

// Mouth and eyebrows of the face for each sound: [width, height, roundness, teeth, brows]
const MOUTH = {
  aah: [62, 70, 0.5, false, 0], ehh: [74, 44, 0.4, false, 0], eee: [96, 22, 0.2, true, 0.2],
  ooo: [46, 52, 1, false, 0], uuu: [30, 32, 1, false, 0], mmm: [70, 4, 0, false, 0], sss: [86, 18, 0.2, true, 0],
  low: [64, 60, 0.5, false, -1], high: [40, 44, 0.8, false, 1], long: [60, 66, 0.5, false, 0],
};

function drawFace(c, x, y, r, step, t, open, color, mood) {
  const [mw, mh, round, teeth, brows] = MOUTH[step] || MOUTH.aah;
  const bob = Math.sin(t * 2.2) * 6;
  c.save(); c.translate(x, y + bob);
  glow(c, 0, 0, r * 1.45, "rgba(255,255,255,0.22)");
  const body = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  body.addColorStop(0, "#fff7e0"); body.addColorStop(1, color);
  c.fillStyle = body; c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill();
  // eyes (blink now and then; happy arcs when a sound is learnt)
  const blink = Math.sin(t * 0.9) > 0.985 ? 0.12 : 1;
  c.fillStyle = "#2b2d42"; c.strokeStyle = "#2b2d42"; c.lineWidth = 7; c.lineCap = "round";
  if (mood === "happy") { c.beginPath(); c.arc(-r * 0.32, -r * 0.18, 16, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); c.beginPath(); c.arc(r * 0.32, -r * 0.18, 16, Math.PI * 1.1, Math.PI * 1.9); c.stroke(); }
  else { c.beginPath(); c.ellipse(-r * 0.32, -r * 0.18, 13, 15 * blink, 0, 0, Math.PI * 2); c.ellipse(r * 0.32, -r * 0.18, 13, 15 * blink, 0, 0, Math.PI * 2); c.fill(); }
  // eyebrows: up for a high note, down for a low one
  c.lineWidth = 6;
  for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * r * 0.2, -r * 0.42 - brows * 12); c.lineTo(s * r * 0.44, -r * 0.42 - brows * 12 + (brows < 0 ? -8 : 6) * (brows ? 1 : 0.4)); c.stroke(); }
  // cheeks
  c.fillStyle = "rgba(239,71,111,0.35)"; c.beginPath(); c.arc(-r * 0.55, r * 0.15, 18, 0, Math.PI * 2); c.arc(r * 0.55, r * 0.15, 18, 0, Math.PI * 2); c.fill();
  // mouth: its shape is the sound's, it opens a little more with the voice
  const k = 0.82 + 0.25 * open, w = mw * (round > 0.9 ? k : 1), h = Math.max(4, mh * k);
  c.translate(0, r * 0.36);
  c.fillStyle = "#5a1a2b";
  c.beginPath();
  if (step === "mmm") { c.strokeStyle = "#5a1a2b"; c.lineWidth = 9; c.moveTo(-w / 2, 0); c.quadraticCurveTo(0, 6, w / 2, 0); c.stroke(); }
  else { c.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); c.fill(); }
  if (teeth) { c.fillStyle = "#fff"; c.fillRect(-w / 2 + 10, -h / 2 + 1, w - 20, Math.min(10, h / 2)); }
  if (step !== "mmm" && step !== "sss" && h > 24) { c.fillStyle = "#ff8fab"; c.beginPath(); c.ellipse(0, h / 4, w / 3.2, h / 5, 0, 0, Math.PI * 2); c.fill(); }
  c.restore();
}

// Short lines that fit: split on spaces (no browser wrapping on canvas).
function wrap(c, text, maxW, size) {
  c.save(); c.font = `700 ${size}px "Baloo 2", "Noto Nastaliq Urdu", system-ui, sans-serif`;
  const words = String(text).split(" "), lines = [];
  let line = "";
  for (const w of words) { const tryL = line ? line + " " + w : w; if (c.measureText(tryL).width > maxW && line) { lines.push(line); line = w; } else line = tryL; }
  if (line) lines.push(line);
  c.restore();
  return lines;
}

const def = {
  id: "voice",
  version: "6.6.0",
  title: "My Voice",
  color: "#7c5cff",
  focus: "Level 0: the games get to know your voice",
  input: "mic",
  mic: { vowels: true, pitch: true, vad: true, onDb: 8, offDb: 5, softDb: 5 },
  noProgress: true,          // not a level with stars and stickers: it opens Level 1 of the voice games
  levelBase: 0,              // shown as "Level 0"
  inputLabel: "Microphone (only numbers about the voice are kept, on this device)",
  touchLabel: "Level 0 needs the microphone",
  skills: ["Each sound once, in the child's own voice"],
  howTo: [
    ["🙂", "Copy the face: it shows the mouth shape for each sound."],
    ["🎤", "Make each sound until the ring is full. Take your time."],
    ["⭐", "Then every voice game knows your voice."],
  ],
  levels: [{ name: "My Voice", goal: "Make each sound once: A, E, I, O, U, a hum, a hiss, a low and a high voice, and one long aaa. About two minutes." }],

  drawPreview(c, li, t = 0) {
    const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#5f4bdb"); bg.addColorStop(1, "#b06ab3");
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    drawFace(c, W / 2, H / 2, 190, "aah", t, 0.5 + 0.5 * Math.sin(t * 3), "#ffd166", null);
  },

  create(ctx) {
    const sensors = ctx.mode === "sensors" && ctx.mic;
    const mic = ctx.mic;
    const g = {
      done: false, i: 0, phase: "listen", phaseT: 0, flash: 0,
      templates: {}, formants: {}, hum: [], vowelHum: [], speakHz: [], lowHz: [], highHz: [],
      holdSec: 0, hiss: false, steps: {}, skippedAll: false, saved: null,
      st: null, open: 0,
    };
    // a fresh start: the sounds are learnt again from this child (the references still guard each one)
    if (sensors) { mic.setTemplates && mic.setTemplates({}); mic.setAnchors && mic.setAnchors(null); }
    const step = () => STEPS[Math.min(g.i, STEPS.length - 1)];
    const fresh = () => ({ t: 0, prints: [], samples: [], hum: [], hz: [], last: null, quietT: 0, wrongT: 0, heardAs: null, reminders: 0, tries: 0, cur: 0, gap: 0, best: 0, started: false });
    const promptKey = (s) => "v0_say_" + s.id;
    const sayPrompt = () => ctx.say(promptKey(step()));

    // a hum often sits near U or O; only a clear A, E or I said instead of the hum is refused
    const openVowel = () => { const v = mic.print ? clearlyOtherByReference(mic.print, "mmm") : null; return !!v && v !== "uuu" && v !== "ooo"; };
    const heardVoice = () => !mic.hiss && (((mic.voiced || mic.speech) && mic.periodic) || (mic.vadSpeech && (mic.periodic || mic.voiced)));

    const nextStep = (result) => {
      const s = step();
      g.steps[s.id] = result;
      ctx.event("voice_step", { sound: s.id, result });
      if (result === "ok") { ctx.sfx.success(); ctx.fx.burst(400, 360, { n: 22 }); ctx.praise(400, 600); }
      g.phase = "got"; g.phaseT = 0; g.flash = 1;
    };
    const advance = () => {
      g.i++;
      if (g.i >= STEPS.length) return finish();
      g.st = fresh(); g.phase = "listen"; g.phaseT = 0;
      sayPrompt();
    };
    const finish = () => {
      const learnt = Object.values(g.steps).filter((r) => r === "ok").length;
      if (sensors && learnt > 0) {
        g.saved = buildProfile(g);
        saveVoice(g.saved);
      } else if (!getVoice()) {
        saveVoice({ done: false, skipped: true, at: Date.now(), templates: g.templates, steps: g.steps });
      }
      g.done = true;
    };
    // a grown-up passes one sound, or the whole of Level 0
    const skipStep = () => { if (g.phase !== "listen") return; ctx.event("voice_step_skipped", { sound: step().id }); nextStep("skipped"); };
    const skipAll = () => {
      ctx.event("voice_warmup_skipped", { at_step: step().id });
      g.skippedAll = true;
      for (const s of STEPS) if (!g.steps[s.id]) g.steps[s.id] = "skipped";
      g.i = STEPS.length; finish();
    };
    const controls = () => ctx.setControls(sensors
      ? [{ id: "skip", kind: "tap", label: ctx.t("skip"), onTap: skipStep }, { id: "skipAll", kind: "tap", label: ctx.t("v0_skipAll"), onTap: skipAll }]
      : [{ id: "skipAll", kind: "tap", label: ctx.t("v0_skipAll"), onTap: skipAll }]);

    g.start = () => { g.st = fresh(); controls(); if (sensors) sayPrompt(); else ctx.say("v0_needMic"); };

    const learnVowelStep = (s, st) => {
      const tpl = learnPrint(s.id, st.prints, g.templates);
      if (tpl) {
        g.templates[s.id] = tpl; g.formants[s.id] = st.samples;
        mic.setTemplates && mic.setTemplates({ ...g.templates });
        g.speakHz.push(...st.hz);
        ctx.event("vowel_learnt", { sound: s.id, frames: st.prints.length });
        return nextStep("ok");
      }
      // too close to a vowel already learnt (the child said that one again): once more, then move on
      if (st.tries < 1) { g.st = { ...fresh(), tries: 1 }; g.again = 1.6; ctx.sfx.soft(); ctx.say("v0_again"); ctx.event("voice_step_again", { sound: s.id }); return; }
      g.formants[s.id] = st.samples;
      nextStep("unclear");
    };

    g.update = (dt) => {
      g.phaseT += dt; g.flash = Math.max(0, g.flash - dt * 1.5); g.again = Math.max(0, (g.again || 0) - dt);
      g.open = lerp(g.open, sensors && heardVoice() ? clamp(mic.level01 * 1.6, 0, 1) : 0, 0.25);
      if (g.phase === "got") { if (g.phaseT > GOT_SEC) advance(); return; }
      if (!sensors) return;
      if (mic.selfSound) return;           // the game's own voice is not the child's
      const s = step(), st = g.st;
      const before = st.t + st.best + st.cur;
      const voice = heardVoice();
      if (s.kind === "vowel") {
        const other = voice && mic.clearlyOtherThan ? mic.clearlyOtherThan(s.id) : false;
        if (voice && !other && (mic.formants || mic.lastPrint)) {
          st.t += dt; st.wrongT = Math.max(0, st.wrongT - dt);
          if (mic.formants) st.samples.push([mic.formants.f1, mic.formants.f2]);
          if (mic.lastPrint && mic.lastPrint !== st.last) { st.prints.push(mic.lastPrint); st.last = mic.lastPrint; }
          if (mic.humRatio != null) g.vowelHum.push(mic.humRatio);
          if (mic.pitchHz && mic.periodic) st.hz.push(mic.pitchHz);
          if (st.t >= NEED_SEC.vowel) return learnVowelStep(s, st);
        } else if (other) { st.wrongT += dt; if (st.wrongT > 0.8) st.heardAs = mic.otherVowel || null; }
      } else if (s.kind === "hum") {
        // a hum, not a vowel said instead (the reference fingerprints know a typical hum)
        if (voice && mic.periodic && mic.humRatio != null && !openVowel()) { st.t += dt; st.hum.push(mic.humRatio); }
        if (st.t >= NEED_SEC.hum) { g.hum = st.hum; return nextStep("ok"); }
      } else if (s.kind === "hiss") {
        if (mic.hiss) st.t += dt;
        if (st.t >= NEED_SEC.hiss) { g.hiss = true; return nextStep("ok"); }
      } else if (s.kind === "pitch") {
        if (voice && mic.periodic && mic.pitchHz) { st.t += dt; st.hz.push(mic.pitchHz); }
        if (st.t >= NEED_SEC.pitch) {
          // the high note must be higher than the low one: ask once more if it was not
          if (s.id === "high" && g.lowHz.length && med(st.hz) < med(g.lowHz) * 1.06 && st.tries < 1) {
            g.st = { ...fresh(), tries: 1 }; g.again = 1.6; ctx.sfx.soft(); ctx.say("v0_higher"); ctx.event("voice_step_again", { sound: s.id }); return;
          }
          if (s.id === "low") g.lowHz = st.hz; else g.highHz = st.hz;
          return nextStep("ok");
        }
      } else if (s.kind === "hold") {
        if (voice) { st.cur += dt; st.gap = 0; st.started = true; }
        else if (st.started) {
          st.gap += dt;
          if (st.gap > LONG_GAP) { st.best = Math.max(st.best, st.cur); st.cur = 0; st.started = false; if (st.best >= 1) { g.holdSec = st.best; return nextStep("ok"); } }
        }
        if (st.cur >= LONG_MAX) { g.holdSec = st.cur; return nextStep("ok"); }
      }
      // waiting: a reminder every few seconds without progress, never moving on by itself
      const after = st.t + st.best + st.cur;
      if (after > before) st.quietT = 0;
      else if ((st.quietT += dt) > REMIND_SEC) { st.quietT = 0; st.reminders++; ctx.event("voice_step_reminder", { sound: s.id, reminder: st.reminders }); sayPrompt(); }
    };

    g.draw = (c) => {
      const s = step(), st = g.st || fresh(), t = ctx.anim;
      const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#4b3cc4"); bg.addColorStop(1, "#a35fb0");
      c.fillStyle = bg; c.fillRect(0, 0, W, H);
      motes(c, t, { n: 26, color: "rgba(255,255,255,0.35)", size: 3 });
      // the sound chips along the top
      const n = STEPS.length, gap = 98, x0 = W / 2 - ((n - 1) * gap) / 2;
      STEPS.forEach((x, j) => {
        const res = g.steps[x.id], now = j === g.i && !g.done;
        const cx = x0 + j * gap, cy = 62, sz = now ? 76 : 62;
        c.save(); c.globalAlpha = res || now ? 1 : 0.55;
        c.fillStyle = res === "ok" ? "#06d6a0" : res ? "rgba(255,255,255,0.4)" : now ? x.color : "rgba(255,255,255,0.22)";
        rr(c, cx - sz / 2, cy - sz / 2, sz, sz, 20); c.fill();
        if (now) { c.strokeStyle = "#fff"; c.lineWidth = 4; rr(c, cx - sz / 2, cy - sz / 2, sz, sz, 20); c.stroke(); }
        c.restore();
        label(c, res === "ok" ? "✓" : x.chip, cx, cy + 2, { size: now ? 40 : 32, color: res === "ok" || now ? "#2b2d42" : "#fff", shadow: false, weight: 800 });
      });
      // the face shows the mouth shape; the ring around it fills with the child's voice
      const need = s.kind === "hold" ? null : NEED_SEC[s.kind];
      const prog = g.phase === "got" ? 1 : need ? st.t / need : clamp((st.cur || st.best) / 5, 0, 1);
      ring(c, 400, 392, 205, prog, { color: s.color, width: 18, track: "rgba(255,255,255,0.2)" });
      drawFace(c, 400, 392, 168, s.id, t, g.open, "#ffd166", g.phase === "got" ? "happy" : null);
      if (g.phase === "got" && g.steps[s.id] === "ok") for (let k = 0; k < 6; k++) { const a = t * 2 + (k * Math.PI) / 3; sparkle(c, 400 + Math.cos(a) * 240, 392 + Math.sin(a) * 240, 14, "#fff", a); }
      // right side: the letter, what to do, and a hint
      const rx = 920;
      if (!sensors) {
        wrap(c, ctx.t("v0_needMic"), 560, 40).forEach((ln, k) => label(c, ln, rx, 300 + k * 52, { size: 40 }));
      } else {
        c.save(); c.fillStyle = s.color; rr(c, rx - 70, 150, 140, 140, 36); c.fill(); c.restore();
        label(c, s.kind === "vowel" || s.kind === "hum" || s.kind === "hiss" ? VOWEL_LETTER[s.id] || s.chip : s.chip, rx, 224, { size: s.kind === "pitch" || s.kind === "hold" ? 74 : 92, color: "#2b2d42", shadow: false, weight: 800 });
        const lines = wrap(c, ctx.t(promptKey(s)), 580, 44);
        lines.forEach((ln, k) => label(c, ln, rx, 350 + k * 54, { size: 44 }));
        const y = 360 + lines.length * 54 + 20;
        let hint = "";
        if (g.phase === "got") hint = g.steps[s.id] === "ok" ? ctx.t("gotIt") : ctx.t("v0_next");
        else if (g.again > 0) hint = ctx.t(s.id === "high" ? "v0_higher" : "v0_again");
        else if (st.heardAs && st.heardAs !== s.id) hint = ctx.t("v0_heardAs", { s: VOWEL_LETTER[st.heardAs] || st.heardAs });
        else if (s.kind === "hold") hint = st.cur > 0.3 || st.best ? ctx.t("v0_seconds", { n: Math.floor(Math.max(st.cur, st.best)) }) : ctx.t("v0_breath");
        else if (st.t > 0.2) hint = ctx.t("keepGoingCal");
        else if (st.reminders >= 2) hint = ctx.t("v0_grownSkip");
        if (hint) label(c, hint, rx, y, { size: 32, color: "#ffe8a3", weight: 600 });
        label(c, ctx.t("v0_stepOf", { n: Math.min(g.i + 1, STEPS.length), m: STEPS.length }), rx, H - 54, { size: 26, color: "rgba(255,255,255,0.8)", weight: 500 });
      }
    };

    g.result = () => {
      const learnt = STEPS.filter((s) => g.steps[s.id] === "ok");
      const p = g.saved && g.saved.pitch;
      return {
        completed: true,
        score: clampScore(Math.round((learnt.length / STEPS.length) * 100)),
        metrics: {
          sounds_total: STEPS.length,
          sounds_learnt: learnt.length,
          sounds_skipped: STEPS.filter((s) => g.steps[s.id] === "skipped").length,
          vowels_learnt: STEPS.filter((s) => s.kind === "vowel" && g.steps[s.id] === "ok").map((s) => s.id),
          hum_learnt: g.steps.mmm === "ok",
          hiss_heard: g.hiss,
          low_note_hz: p ? p.lo : null,
          high_note_hz: p ? p.hi : null,
          speaking_note_hz: p ? p.speak : null,
          range_semitones: p && p.lo && p.hi ? Math.round(12 * Math.log2(p.hi / p.lo) * 10) / 10 : null,
          longest_aaa_sec: Math.round(g.holdSec * 10) / 10,
          skipped_by_grown_up: g.skippedAll,
          stored: "features only, on this device",
        },
        summary: [
          { label: ctx.t("v0_learnt"), value: `${learnt.length} / ${STEPS.length}` },
          ...(g.holdSec ? [{ label: ctx.t("v0_hold"), value: ctx.t("v0_seconds", { n: Math.round(g.holdSec) }) }] : []),
        ],
      };
    };
    return g;
  },
};

export default def;
