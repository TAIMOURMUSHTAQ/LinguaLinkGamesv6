// HOLD THE SOUND: hold one sound as long as the level asks. Seven modules (A, E, O, U, M, S, H), each
// with 4 levels: 5, 10, 15 and 20 seconds. The friend of the module (a balloon for A, a kite for E, a
// bubble for O, the moon for U, a bee for M, a snake for S, the wind for H) travels along its path
// while the sound is held. Halfway is a flag: before it, a break sends the friend back to the start;
// after it, back to the flag only (kit/sustain.js holds the rules).
// Guided by the therapist: no instructions and no spoken voice. The patient sees pictures and practice
// dots only; the numbers (longest hold, breaks, practices) go to the therapist in the result.
// Voice only (no touch controls). Stop ends a practice as not completed.
import { W, H, sky, hills, label, clamp, lerp, rr, glow, star, vignette, emoji } from "../kit/draw.js";
import { cloudLayer, motes, SparkTrail } from "../kit/scene.js";
import { savedVowels, rememberVowels, savedPrints, rememberPrints } from "../kit/vowelcheck.js";
import { MODULES, moduleById, currentModule, LEVELS, PRACTICES_TO_PASS, HoldMeter, hearSound, breathBefore, VOWEL_OF, makeLearner,
  recordPractice, getModuleProgress, levelCounts, daysSince } from "../kit/sustain.js";

const END_SEC = 2.4;            // the celebration before the practice ends
const TX0 = 170, TX1 = 1110, TY = 470;   // the path

export { currentModule };

function drawScene(c, m, t, li) {
  sky(c, m.sky[0], m.sky[1]);
  if (m.id === "u") {            // night for the moon
    for (let i = 0; i < 40; i++) star(c, (i * 197) % W, (i * 89) % 380 + 20, 2 + (i % 3), "#fff8d6", t + i);
  } else cloudLayer(c, t, { n: 3, y: 90, gap: 130, speed: 10, scale: 0.7, seed: 4 + li, alpha: 0.75 });
  hills(c, { y: 560, amp: 70, color: m.id === "u" ? "#2d3a6b" : "#9fd8b0", seed: 3 + li, offset: t * 6 });
  hills(c, { y: 630, amp: 50, color: m.id === "u" ? "#23305a" : "#74c69d", seed: 9 + li, offset: t * 12 });
  motes(c, t, { n: 10, seed: 7, rise: 10 });
}

// The path, the flag at the checkpoint, the finish, and the part already done.
function drawPath(c, m, p, cpReached, t) {
  c.save();
  c.lineCap = "round";
  c.strokeStyle = "rgba(255,255,255,0.75)"; c.lineWidth = 34;
  c.beginPath(); c.moveTo(TX0, TY); c.lineTo(TX1, TY); c.stroke();
  if (p > 0) {
    c.strokeStyle = m.color; c.lineWidth = 26;
    c.beginPath(); c.moveTo(TX0, TY); c.lineTo(lerp(TX0, TX1, p), TY); c.stroke();
  }
  c.restore();
  // the flag halfway: it waves once reached
  const fx = (TX0 + TX1) / 2;
  c.save(); c.strokeStyle = "#6b4f3a"; c.lineWidth = 6;
  c.beginPath(); c.moveTo(fx, TY - 10); c.lineTo(fx, TY - 120); c.stroke(); c.restore();
  const wave = cpReached ? Math.sin(t * 6) * 8 : 0;
  c.save(); c.fillStyle = cpReached ? "#ffd43b" : "rgba(255,255,255,0.85)";
  c.beginPath(); c.moveTo(fx, TY - 120); c.quadraticCurveTo(fx + 40, TY - 112 + wave, fx + 74, TY - 100); c.lineTo(fx, TY - 76); c.closePath(); c.fill(); c.restore();
  if (cpReached) star(c, fx + 30, TY - 100, 10, "#fff", t);
  // the finish
  emoji(c, "🏁", TX1 + 10, TY - 70, 64);
}

const def = {
  id: "sustain",
  version: "6.9.0",
  title: "Hold the Sound",
  color: "#4dabf7",
  focus: "Hold one sound for longer and longer",
  input: "mic",
  mic: { vowels: true, pitch: true, vad: true, onDb: 9, offDb: 5, softDb: 6 },
  inputLabel: "Microphone (the sound held)",
  touchLabel: "This game is played only with the voice. In Grown-ups, set controls to Automatic or Sensors.",
  voiceOnly: true,
  privateResults: true,        // the patient sees no numbers; results go to the therapist only
  skills: ["Long sounds", "Steady voice"],
  howTo: [],
  levels: LEVELS,
  modules: MODULES,

  // the level card's title: the module and the hold ("A · 5 seconds")
  levelTitle(config, li, levelName) { return `${moduleById(currentModule(config)).letter} · ${levelName}`; },

  drawPreview(c, li, t = 0) {
    const m = moduleById(currentModule({}));
    drawScene(c, m, t, li);
    const p = (Math.sin(t * 0.6) * 0.5 + 0.5) * 0.9;
    drawPath(c, m, p, p >= 0.5, t);
    emoji(c, m.emoji, lerp(TX0, TX1, p), TY - 70 + Math.sin(t * 3) * 8, 110);
    label(c, m.letter, W / 2, 190, { size: 150, color: "#2b2d42", shadow: false, weight: 800 });
    vignette(c, 0.15);
  },

  create(ctx) {
    const L = ctx.level, li = ctx.levelIndex;
    const mod = currentModule(ctx.config), M = moduleById(mod);
    const sensors = ctx.mode === "sensors" && ctx.mic;
    const meter = new HoldMeter(L.target, L.checkpoint);
    const sparks = new SparkTrail({ reduced: ctx.reduced, life: 1, size: 9 });
    const st = {};                // the sound check's own state (kit/sustain.js hearSound)
    const g = {
      done: false, stopped: false, recorded: false,
      module: mod, meter, heard: "silent", shownP: 0, endT: 0,
      noBreathStarts: 0, wasRight: false, learnt: null,
    };
    // the patient's own vowels: learnt the first time each is held (as in Balloon Breeze), kept for next time
    const vowel = VOWEL_OF[mod];
    if (sensors && vowel) {
      const saved = savedVowels();
      if (saved) ctx.mic.setAnchors(saved);
      if (ctx.mic.setTemplates) ctx.mic.setTemplates(savedPrints());
      const known = ctx.mic.templates ? ctx.mic.templates[vowel] : ctx.mic.personal && ctx.mic.personal[vowel];
      if (!known) { st.learning = true; g.learn = makeLearner(mod, { anchors: rememberVowels, prints: rememberPrints }); }
    }
    ctx.event("practice_start", { module: mod, sound: M.sound, target_sec: L.target, checkpoint_sec: L.checkpoint, learning: !!g.learn });

    const learnStep = (dt) => {
      const done = g.learn && g.learn.step(ctx.mic, dt);
      if (!done) return;
      ctx.event("vowel_learnt", { sound: vowel, ...done });
      g.learn = null; st.learning = false;
    };

    const stop = () => {
      if (g.done || g.endT > 0) return;
      g.stopped = true;
      ctx.event("practice_stopped", { progress_sec: Math.round(meter.progress * 10) / 10 });
      g.done = true;
    };
    ctx.setControls([{ id: "stop", kind: "tap", label: ctx.t("sustainStop"), onTap: stop }]);

    g.start = () => {};
    g.update = (dt0) => {
      // The hold counts real seconds. The engine gives at most 0.05 s per frame, so on a slow phone (10-20
      // frames a second) a 5 s hold would take 5-10 s; the real time since the last frame is used instead
      // (at most 0.25 s, so coming back from a pause adds nothing noticeable).
      const now = typeof performance !== "undefined" ? performance.now() / 1000 : null;
      const dt = now != null && g.lastT != null ? Math.min(0.25, Math.max(dt0, now - g.lastT)) : dt0;
      g.lastT = now;
      if (g.endT > 0) { g.endT -= dt; if (g.endT <= 0) g.done = true; return; }
      if (!sensors) return;
      if (ctx.mic.selfSound) return;
      if (g.learn) learnStep(dt);
      let heard = hearSound(mod, ctx.mic, st, dt);
      // H: a hold starts only right after the breath "h"
      if (mod === "h" && !meter.holding && heard === "right" && !breathBefore(st)) {
        if (!g.noBreathNow) { g.noBreathStarts++; g.noBreathNow = true; ctx.event("no_breath_start", {}); }
        heard = "unsure";
      }
      if (heard === "silent") g.noBreathNow = false;
      g.heard = heard;
      const ev = meter.update(dt, heard);
      if (ev === "checkpoint") { ctx.event("checkpoint", { sec: Math.round(meter.time * 10) / 10 }); ctx.fx.burst((TX0 + TX1) / 2 + 30, TY - 100, { n: 24, speed: 220 }); ctx.sfx.chime && ctx.sfx.chime(2); }
      else if (ev === "break") ctx.event("voice_break", { before_checkpoint: meter.cpAt == null, back_to_sec: meter.base });
      else if (ev === "done") {
        ctx.event("practice_complete", { sec: Math.round(meter.time * 10) / 10 });
        ctx.sfx.success(); ctx.fx.burst(TX1, TY - 60, { n: 40 }); ctx.praise(W / 2, 300);
        g.endT = END_SEC;
      }
    };

    g.draw = (c) => {
      const tm = ctx.anim;
      drawScene(c, M, tm, li);
      // the friend moves smoothly: forward with the sound, gently back after a break
      const target = meter.progress / L.target;
      g.shownP = lerp(g.shownP, target, target < g.shownP ? 0.08 : 0.35);
      drawPath(c, M, g.shownP, meter.cpAt != null, ctx.time);
      const on = g.heard === "right" && meter.holding;
      const x = lerp(TX0, TX1, g.shownP), y = TY - 78 + Math.sin(ctx.time * (on ? 8 : 2)) * (on ? 10 : 5) - (g.endT > 0 ? (END_SEC - g.endT) * 60 : 0);
      if (on) glow(c, x, y, 90, "rgba(255,255,255,0.7)");
      const dtDraw = Math.max(0, ctx.time - (g.lastDraw || 0)); g.lastDraw = ctx.time;
      sparks.update(dtDraw);
      if (on) sparks.add(x - 40, y + 20, dtDraw, 30);
      sparks.draw(c);
      emoji(c, M.emoji, x, y, 120 + (g.endT > 0 ? (END_SEC - g.endT) * 30 : 0));
      // the sound's letter, big, in the corner
      c.save(); c.fillStyle = "rgba(255,255,255,0.92)"; c.beginPath(); c.arc(W - 120, 120, 72, 0, Math.PI * 2); c.fill(); c.restore();
      c.save(); c.fillStyle = M.color; c.globalAlpha = on ? 0.9 : 0.35; c.beginPath(); c.arc(W - 120, 120, 60, 0, Math.PI * 2); c.fill(); c.restore();
      label(c, M.letter, W - 120, 124, { size: 76, color: "#2b2d42", shadow: false, weight: 800 });
      // practice dots for this level (successes towards the 3)
      const n = levelCounts(mod, li, ctx.config).ok;
      for (let k = 0; k < PRACTICES_TO_PASS; k++) {
        c.save(); c.fillStyle = k < n ? M.color : "rgba(255,255,255,0.6)"; c.strokeStyle = "#2b2d42"; c.lineWidth = 3;
        c.beginPath(); c.arc(80 + k * 44, 80, 15, 0, Math.PI * 2); c.fill(); c.stroke(); c.restore();
      }
      vignette(c, 0.15);
    };

    g.hud = () => ({ progress: "" });

    // The result: the numbers for the therapist (never shown to the patient), and the practice counted.
    g.result = () => {
      const s = meter.summary();
      const completed = s.completed && !g.stopped;
      const prog = getModuleProgress(mod);
      const serverLast = ctx.config.sustainModule === mod && ctx.config.sustainLast ? ctx.config.sustainLast : null;
      const days = daysSince(serverLast || prog.last);
      if (!g.recorded) {
        g.recorded = true;
        recordPractice(mod, li, { completed, longest: s.longest_hold_sec, breaks: s.voice_breaks });
        const v = (ctx.config._sustainVisit ||= {});
        const k = `${mod}:${li}`; (v[k] ||= { ok: 0, fail: 0 });
        if (completed) v[k].ok++; else v[k].fail++;
      }
      const counts = levelCounts(mod, li, ctx.config);
      g.counts = counts;
      return {
        completed,
        score: completed ? 100 : Math.round((meter.progress / L.target) * 100),
        settings: { module: mod, sound: M.sound },
        metrics: {
          module: mod,
          sound: M.sound,
          target_hold_sec: L.target,
          checkpoint_sec: L.checkpoint,
          ...s,
          completed,
          stopped: g.stopped,
          level_successes: counts.ok,
          level_failures: counts.fail,
          practices_to_pass: PRACTICES_TO_PASS,
          level_passed: counts.ok >= PRACTICES_TO_PASS,
          days_since_last_practice: days,
          starts_without_breath: mod === "h" ? g.noBreathStarts : null,
        },
        summary: [],
      };
    };

    // What the patient sees after the practice: a picture and the practice dots (no numbers).
    g.patientCard = () => ({ emoji: M.emoji, done: g.counts ? g.counts.ok : 0, need: PRACTICES_TO_PASS });
    return g;
  },
};

export default def;
