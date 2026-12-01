// COLOUR BY VOICE: colour a picture line by line with the voice. A picture (a road, a box, a house, a
// zigzag, a castle...) is drawn as dotted lines, and the brush colours one line at a time, only while
// the voice does what that line asks:
//   Levels 1 to 3 (the way the line goes):  a line going up: a high voice, held high (a little mouse);
//     a line straight across: a steady voice, the same note all along; a line going down: a low voice,
//     held low (a big bear).
//   Levels 4 and 5 (the height of the line is the note): the brush follows the line, so a sloping line
//     is a slide of the voice from one note to another, and a line straight across is one exact note.
// When every line is coloured the picture fills with colour. From simple lines to whole pictures, with
// quicker changes (zigzags) in between.
// Like Voice Painter, the voice is measured against the child's own voice: their Level 0 (My Voice)
// profile, else a short "aaah" voice check, which the two games share. Loudness does not matter.
// The middle note must be the voice of whoever is playing now (a man's voice is about an octave below
// a woman's), so:
//   - "high" and "low" (levels 1 to 3) mean moving from where the voice is: a line going up asks for
//     a rise above the note of the line before (when that note was low) or above the middle note,
//     and a line going down for a fall below it. The move must be held for a moment (HOLD).
//   - A new voice: when the middle note came from earlier (this visit, or a Level 0 profile), the
//     first seconds of voice are compared with what the line asks; a voice far from it (a different
//     player) gets a new "aaah" check at once.
//   - No guessed middle note: if the check heard no clear voice, the first moment of colouring sets it.
//   - Pitches more than an octave from the middle note (other voices, noise) are not used.
// The speech detector (Silero) is not used here: it does not count held vowels or hums as speech.
// The game never moves on by itself: a line waits for the voice, is named again after a quiet
// moment and made a little easier, and only a grown-up's Skip passes it.
// Voice only: microphone pitch (on the device, nothing is recorded). There are no touch or key
// controls (def.voiceOnly): in touch mode the card says the microphone is needed.
import { W, H, sky, label, clamp, lerp, glow, star, vignette, rr, emoji } from "../kit/draw.js";
import { motes, twinkles } from "../kit/scene.js";
import { clampScore } from "../kit/results.js";
import { pitchPlan } from "../kit/voiceprofile.js";
import { PitchTrack, rememberedCenter, rememberCenter } from "./pitch.js";

// Each picture: its corner points, on a square from (0, 0) bottom left to (1, 1) top right. closed:
// the last point joins the first, and the picture fills with colour at the end.
export const SHAPES = {
  road: { emoji: "🛣️", fill: "#adb5bd", closed: false, pts: [[0.08, 0.5], [0.92, 0.5]] },
  pole: { emoji: "🚩", fill: "#ff8787", closed: false, pts: [[0.5, 0.08], [0.5, 0.92]] },
  box: { emoji: "🎁", fill: "#ffa8a8", closed: true, pts: [[0.2, 0.15], [0.2, 0.85], [0.8, 0.85], [0.8, 0.15]] },
  tent: { emoji: "⛺", fill: "#ffc078", closed: true, pts: [[0.12, 0.15], [0.5, 0.85], [0.88, 0.15]] },
  house: { emoji: "🏠", fill: "#ffd8a8", closed: true, pts: [[0.2, 0.1], [0.2, 0.55], [0.5, 0.9], [0.8, 0.55], [0.8, 0.1]] },
  boat: { emoji: "⛵", fill: "#74c0fc", closed: true, pts: [[0.08, 0.5], [0.25, 0.18], [0.75, 0.18], [0.92, 0.5]] },
  zigzag: { emoji: "⚡", fill: "#ffe066", closed: false, pts: [[0.04, 0.3], [0.2, 0.72], [0.36, 0.3], [0.52, 0.72], [0.68, 0.3], [0.84, 0.72], [0.96, 0.4]] },
  crown: { emoji: "👑", fill: "#ffd43b", closed: true, pts: [[0.14, 0.2], [0.14, 0.75], [0.32, 0.5], [0.5, 0.88], [0.68, 0.5], [0.86, 0.75], [0.86, 0.2]] },
  mountains: { emoji: "🏔️", fill: "#a5d8ff", closed: true, pts: [[0.04, 0.15], [0.26, 0.62], [0.42, 0.36], [0.62, 0.88], [0.8, 0.42], [0.96, 0.15]] },
  diamond: { emoji: "💎", fill: "#99e9f2", closed: true, pts: [[0.5, 0.1], [0.85, 0.5], [0.5, 0.9], [0.15, 0.5]] },
  star: { emoji: "⭐", fill: "#ffe066", closed: true, pts: starPoints() },
  castle: { emoji: "🏰", fill: "#d0bfff", closed: true, pts: [[0.1, 0.1], [0.1, 0.68], [0.24, 0.68], [0.24, 0.55], [0.4, 0.55], [0.4, 0.86], [0.6, 0.86], [0.6, 0.55], [0.76, 0.55], [0.76, 0.68], [0.9, 0.68], [0.9, 0.1]] },
  fish: { emoji: "🐠", fill: "#ffa94d", closed: true, pts: [[0.12, 0.5], [0.42, 0.8], [0.72, 0.52], [0.9, 0.76], [0.9, 0.24], [0.72, 0.48], [0.42, 0.2]] },
};
function starPoints() {
  const out = [];
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + Math.PI + (i * Math.PI) / 5 + Math.PI / 5, r = i % 2 ? 0.17 : 0.42;
    out.push([0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r]);
  }
  return out;
}

// rule: "way" (levels 1-3: a line up is a high voice, across is a steady voice, down is a low voice) or
// "height" (levels 4-5: the height of the line is the note). sec: seconds of the right voice for a line
// of usual length. range: semitones from the middle note to the top (and to the bottom) of the picture.
// band: for "way", how far above or below the middle note counts as high or low, as a part of the
// range. steady: for "way", how much a steady voice may wobble, in semitones. tol: for "height", how
// close to the line counts, as a part of the picture's height.
export const LEVELS = [
  { name: "Lines and Boxes", goal: "A road, a pole and a box. Up is a high voice, across is a steady voice, down is a low voice.", shapes: ["road", "pole", "box"], rule: "way", sec: 1.6, range: 4, rise: 2, band: 0.35, steady: 1.3, tol: 0.18, settings: { shapes: ["road", "pole", "box"], rule: "way", line_sec: 1.6, range_semitones: 4, rise_semitones: 2 } },
  { name: "Little House", goal: "A tent, a house and a boat, with sloping lines too.", shapes: ["tent", "house", "boat"], rule: "way", sec: 2, range: 4.5, rise: 2, band: 0.38, steady: 1.1, tol: 0.17, settings: { shapes: ["tent", "house", "boat"], rule: "way", line_sec: 2, range_semitones: 4.5, rise_semitones: 2 } },
  { name: "Zigzags", goal: "A zigzag, a crown and mountains: quick changes between high and low.", shapes: ["zigzag", "crown", "mountains"], rule: "way", sec: 1.3, range: 5, rise: 2, band: 0.4, steady: 1, tol: 0.16, settings: { shapes: ["zigzag", "crown", "mountains"], rule: "way", line_sec: 1.3, range_semitones: 5, rise_semitones: 2 } },
  { name: "Voice Slides", goal: "Now the height of the line is your note: slide your voice along a diamond, a house and a boat.", shapes: ["diamond", "house", "boat"], rule: "height", sec: 2.2, range: 5, band: 0.4, steady: 1, tol: 0.17, settings: { shapes: ["diamond", "house", "boat"], rule: "height", line_sec: 2.2, range_semitones: 5 } },
  { name: "Big Pictures", goal: "A star, a castle and a fish, following every line with your note.", shapes: ["star", "castle", "fish"], rule: "height", sec: 2, range: 6, band: 0.4, steady: 0.9, tol: 0.13, settings: { shapes: ["star", "castle", "fish"], rule: "height", line_sec: 2, range_semitones: 6 } },
];

// What a line asks of the voice. a, b: its two ends.
export function lineKind(a, b, rule) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
  const flat = Math.abs(dy) < 0.25 * len;
  if (rule === "height") return flat ? "hold" : dy > 0 ? "slideUp" : "slideDown";
  return flat ? "steady" : dy > 0 ? "high" : "low";
}

// The lines of a picture: [{a, b, kind, len}].
export function linesOf(shape, rule) {
  const P = shape.pts, out = [];
  const n = shape.closed ? P.length : P.length - 1;
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    out.push({ a, b, kind: lineKind(a, b, rule), len: Math.hypot(b[0] - a[0], b[1] - a[1]) });
  }
  return out;
}

// Seconds of the right voice a line takes: longer lines take a little longer.
export function lineSeconds(line, sec) {
  return Math.round(sec * clamp(line.len / 0.45, 0.7, 1.6) * 10) / 10;
}

// Is the voice right for the line? st: the voice in semitones from the middle note. u: how far along
// the line the brush is (0..1). ref: for a steady line, the note the voice started on. base: for a
// line up or down, the note to move from (see moveBase); rise: how far, in semitones (else range x band).
// Whatever the move, a high voice is always at least a little above the middle note (LEAST_ST), and a
// low voice a little below it: coming back to the middle note after a low line is not "high".
// Returns {ok, dir}: dir +1 the voice should go higher, -1 lower, 0 it is right (or just steadier).
export function voiceFits(line, st, { range, band, steady, tol, ref = null, u = 0, base = 0, rise = null }) {
  const need = rise ?? range * band;
  switch (line.kind) {
    case "high": return st >= Math.max(base + need, Math.min(need, LEAST_ST)) ? { ok: true, dir: 0 } : { ok: false, dir: 1 };
    case "low": return st <= Math.min(base - need, -Math.min(need, LEAST_ST)) ? { ok: true, dir: 0 } : { ok: false, dir: -1 };
    case "steady": return ref == null || Math.abs(st - ref) <= steady ? { ok: true, dir: 0 } : { ok: false, dir: 0 };
    default: {
      const y = lerp(line.a[1], line.b[1], u);
      const want = (y - 0.5) * 2 * range;
      return Math.abs(st - want) <= tol * 2 * range ? { ok: true, dir: 0 } : { ok: false, dir: want > st ? 1 : -1 };
    }
  }
}

export const LEAST_ST = 0.75;

// The note a line up or down moves from: the note of the line before when it was on the way (a line
// up after a low line rises from that low note), else the middle note. last: the note the voice held
// on the line before (null: none, or it was skipped).
export function moveBase(kind, last) {
  if (last == null) return 0;
  return kind === "high" ? Math.min(last, 0) : kind === "low" ? Math.max(last, 0) : 0;
}

// What a line expects of the voice, in semitones from the middle note, for telling a different voice:
// a line up a little above the middle, down a little below, across on it, a slide at its height.
export function expectedNote(line, range, u = 0) {
  if (line.kind === "high") return 2;
  if (line.kind === "low") return -2;
  if (line.kind === "steady") return 0;
  return (lerp(line.a[1], line.b[1], u) - 0.5) * 2 * range;
}
// A different voice: the first seconds of voice sit far from what the lines asked (semitones). A man
// on a woman's middle note is about 12 below; a child's big "mouse" voice is rarely 6 above the ask.
export const NEW_VOICE_ST = 6, NEW_VOICE_SEC = 2;
export function isNewVoice(offsets) {
  if (offsets.length < 10) return false;
  const s = [...offsets].sort((a, b) => a - b);
  return Math.abs(s[s.length >> 1]) > NEW_VOICE_ST;
}

// The score: every line counts (a skipped line counts nothing), and so does how much of the voice
// was right while colouring. lines: lines coloured / all lines; onTarget: 0..1.
export function scoreShapes(coloured, total, onTarget) {
  return total ? clampScore((coloured / total) * (0.6 + 0.4 * clamp(onTarget, 0, 1)) * 100) : 0;
}

const CHECK_SEC = 5, CHECK_MIN = 10;
const DEFAULT_HZ = 250;
const GRACE = 0.15;     // a reading that slips for a moment does not stop the brush
const HOLD = 0.3;       // a line up or down colours once the high or low voice is held this long
const FAR_ST = 12;      // pitches further than an octave from the middle note are not this voice
const FROM_PLAY_SEC = 1.2;   // with no voice check: seconds of voice that set the middle note
const REMIND_SEC = 8;

// The picture area on screen, and the voice meter on the left
const AX = 470, AW = 600, AY = 150, AH = 440;
const px = (p) => AX + p[0] * AW, py = (p) => AY + (1 - p[1]) * AH;
const MX = 250, MY0 = 150, MY1 = 590;
export const KIND = {
  high: { color: "#f76707", icon: "🐭", key: "shapeHigh" },
  low: { color: "#7048e8", icon: "🐻", key: "shapeLow" },
  steady: { color: "#1c7ed6", icon: "➡️", key: "shapeSteady" },
  slideUp: { color: "#f76707", icon: "↗️", key: "shapeSlideUp" },
  slideDown: { color: "#7048e8", icon: "↘️", key: "shapeSlideDown" },
  hold: { color: "#1c7ed6", icon: "➡️", key: "shapeHold" },
};

function drawRoom(c, t, li) {
  sky(c, ["#1f4e79", "#2d3a6e", "#3b2a5a", "#1f3a5a", "#26215c"][li] || "#1f4e79", "#141432");
  twinkles(c, t, { n: 26, bottom: H, size: 4, seed: 21 + li });
  glow(c, W / 2 + 120, H / 2, 520, "rgba(120,200,255,0.16)");
  motes(c, t, { n: 12, seed: 5 + li, rise: 4, sway: 20 });
  // the paper
  c.save(); c.shadowColor = "rgba(0,0,0,0.35)"; c.shadowBlur = 30;
  c.fillStyle = "rgba(255,252,245,0.97)"; rr(c, AX - 60, AY - 56, AW + 120, AH + 104, 30); c.fill(); c.restore();
  // the voice meter
  c.save(); c.fillStyle = "rgba(255,255,255,0.16)"; rr(c, MX - 34, MY0 - 10, 68, MY1 - MY0 + 20, 30); c.fill(); c.restore();
}

// The dotted picture, the lines already coloured, and the current line as far as the brush has gone.
function drawShape(c, lines, upto, u, t, fillK = 0, shape = null) {
  c.save(); c.lineCap = "round"; c.lineJoin = "round";
  if (fillK > 0 && shape && shape.closed) {
    c.globalAlpha = fillK * 0.85; c.fillStyle = shape.fill;
    c.beginPath(); shape.pts.forEach((p, i) => (i ? c.lineTo(px(p), py(p)) : c.moveTo(px(p), py(p)))); c.closePath(); c.fill();
    c.globalAlpha = 1;
  }
  lines.forEach((ln, i) => {
    const ax = px(ln.a), ay = py(ln.a), bx = px(ln.b), by = py(ln.b);
    // the dotted line still to colour
    c.strokeStyle = i === upto ? "rgba(43,45,66,0.55)" : "rgba(43,45,66,0.28)"; c.lineWidth = i === upto ? 7 : 6; c.setLineDash([2, 15]);
    c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); c.setLineDash([]);
    const k = i < upto ? 1 : i === upto ? u : 0;
    if (k > 0) {
      c.strokeStyle = KIND[ln.kind].color; c.lineWidth = 18;
      c.beginPath(); c.moveTo(ax, ay); c.lineTo(lerp(ax, bx, k), lerp(ay, by, k)); c.stroke();
    }
  });
  c.restore();
}

const def = {
  id: "shapes",
  version: "6.0.0",
  title: "Colour by Voice",
  color: "#1c7ed6",
  focus: "Colour pictures line by line with a high, steady or low voice",
  input: "mic",
  mic: { pitch: true, onDb: 8, offDb: 5, pitchSmooth: 4 },
  inputLabel: "Microphone (the voice colours each line)",
  recheckVoice: true,
  touchLabel: "This game is played only with the voice. In Grown-ups, set controls to Automatic or Sensors.",
  voiceOnly: true,
  skills: ["High and low voice", "Keeping the voice steady", "Sliding the voice up and down"],
  howTo: [
    ["🎤", "First say “aaah” in your own voice, unless your voice is already known."],
    ["🐭", "A line going up: make your voice high, like a little mouse, and keep it high."],
    ["➡️", "A line going across: keep your voice steady, on the same note."],
    ["🐻", "A line going down: make your voice low, like a big bear, and keep it low."],
    ["🎨", "Colour every line and the picture fills with colour!"],
  ],
  levels: LEVELS,

  drawPreview(c, li, t = 0) {
    drawRoom(c, t, li);
    const L = LEVELS[li], sh = SHAPES[L.shapes[li === 0 ? 2 : 1]], lines = linesOf(sh, L.rule);
    const k = (t * 0.25) % 1, at = k * lines.length;
    drawShape(c, lines, Math.floor(at), at % 1, t, 0, sh);
    for (const [kind, y] of [["high", MY0 + 40], ["steady", (MY0 + MY1) / 2], ["low", MY1 - 40]]) label(c, KIND[kind].icon, MX, y, { size: 44, shadow: false });
  },

  create(ctx) {
    const L = ctx.level;
    const sensors = ctx.mode === "sensors" && ctx.mic;
    const known = sensors && !ctx.config.recalibrate ? rememberedCenter() : null;
    // Level 0 (My Voice): the child's own middle note, and a range that fits their voice
    const plan = sensors && !known && !ctx.config.recalibrate ? pitchPlan(L.range) : null;
    const g = {
      done: false,
      phase: sensors && !known && !plan ? "check" : "ready",
      phaseT: 0,
      center: known || (plan ? plan.center : DEFAULT_HZ),
      centerFrom: known ? "remembered" : plan ? "profile" : sensors ? "check" : "none",
      checkHz: [], checkTries: 0, recheck: false, rechecks: 0,
      // a new voice: checked over the first seconds of voice when the middle note came from earlier
      guard: !!(sensors && (known || plan)), guardOff: [], guardT: 0,
      fromPlay: null,     // [{hz, exp}] while the first voice sets the middle note (no check result)
      last: null, noteSum: 0, noteN: 0, okRun: 0, farT: 0,
      pic: 0, lines: [], line: 0, u: 0, lineT: 0,
      st: null, on: false, ok: false, dir: 0, okAt: -9, ref: null, offT: 0,
      track: new PitchTrack(), pushT: 0, quietRun: 0,
      playT: 0, voiceT: 0, goodT: 0, whisperT: 0, silentT: 0, remindT: 0,
      lowHz: null, highHz: null,
      log: [],            // [{shape, kind, sec, need, skipped}] one per line
      shapesDone: [],     // [{id, coloured, total}]
      revealT: 0,
      range: plan ? plan.range : L.range, baseRange: plan ? plan.range : L.range,
      band: L.band, rise: L.rise ?? L.range * L.band, steady: L.steady, tol: L.tol,
    };
    if (known) ctx.event("voice_check_reused", { center_hz: Math.round(g.center) });
    if (plan) ctx.event("voice_profile_used", { center_hz: Math.round(plan.center), range_semitones: Math.round(plan.range * 10) / 10 });
    // Easier after 2 lines that took long (or a reminder): a high or low voice need not go so far, a
    // steady voice may wobble more, and the line is wider. Harder after 3 quick lines in a row.
    g.adaptive = ctx.makeAdaptive({ upAfter: 3, downAfter: 2 });
    const retune = () => {
      g.band = g.adaptive.scale(L.band, -0.25, 0.1);
      g.rise = g.adaptive.scale(L.rise ?? L.range * L.band, -0.25, 0.1);
      g.steady = g.adaptive.scale(L.steady, 0.3, -0.15);
      g.tol = g.adaptive.scale(L.tol, 0.25, -0.12);
      g.range = g.adaptive.scale(g.baseRange, -0.1, 0);
    };
    const shapeId = () => L.shapes[g.pic];
    const shape = () => SHAPES[shapeId()];
    const cur = () => g.lines[g.line];
    const name = (id) => ctx.t("shp_" + id);
    const sayLine = () => { const ln = cur(); if (ln) ctx.say(KIND[ln.kind].key); };

    const startShape = () => {
      g.phase = "ready"; g.phaseT = 0; g.lines = linesOf(shape(), L.rule); g.line = 0; g.u = 0; g.lineT = 0; g.ref = null;
      g.last = null; g.noteSum = 0; g.noteN = 0; g.okRun = 0;
      ctx.say("shapeReady", { p: name(shapeId()) });
    };
    const nextLine = (skipped) => {
      const ln = cur(), need = lineSeconds(ln, L.sec);
      g.log.push({ shape: shapeId(), kind: ln.kind, sec: Math.round(g.lineT * 10) / 10, need, skipped });
      ctx.event(skipped ? "line_skipped" : "line_done", { shape: shapeId(), line: g.line + 1, kind: ln.kind, sec: Math.round(g.lineT * 10) / 10, need_sec: need });
      if (!skipped) {
        // quick: in less than twice the time it needs
        if (g.lineT <= need * 2 + 1) g.adaptive.success(ctx.time); else g.adaptive.miss(ctx.time);
        ctx.sfx.tick();
        ctx.fx.burst(px(ln.b), py(ln.b), { n: 14, speed: 200, colors: [KIND[ln.kind].color, "#fff", "#ffd43b"] });
      } else { g.adaptive.miss(ctx.time); ctx.sfx.soft(); }
      retune();
      g.last = !skipped && g.noteN ? g.noteSum / g.noteN : null;
      g.noteSum = 0; g.noteN = 0; g.okRun = 0;
      g.line++; g.u = 0; g.lineT = 0; g.ref = null; g.remindT = 0; g.track.reset();
      if (g.line >= g.lines.length) {
        const coloured = g.log.filter((r) => r.shape === shapeId() && !r.skipped).length;
        g.shapesDone.push({ id: shapeId(), coloured, total: g.lines.length });
        ctx.event("picture_done", { shape: shapeId(), lines_coloured: coloured, lines_total: g.lines.length });
        if (coloured === g.lines.length) { ctx.sfx.success(); ctx.praise(W / 2 + 120, 200, "#2b2d42"); }
        ctx.fx.burst(AX + AW / 2, AY + AH / 2, { n: 40, colors: [shape().fill, "#fff", "#ffd43b"] });
        g.phase = "reveal"; g.phaseT = 0;
      } else if (g.lines[g.line].kind !== ln.kind) sayLine();
    };

    ctx.setControls([{ id: "skip", kind: "tap", label: ctx.t("skip"), onTap: () => { if (g.phase === "paint") nextLine(true); } }]);
    g.start = () => { if (g.phase === "check") ctx.say("pitchCheck"); else startShape(); };

    g.update = (dt) => {
      g.phaseT += dt;
      const mic = ctx.mic;
      if (g.phase === "check") {
        // the clock waits while the game itself speaks
        if (mic && mic.selfSound) { g.phaseT -= dt; return; }
        if (mic && mic.periodic && mic.steadyVoice && mic.pitchHz) g.checkHz.push(mic.pitchHz);
        if (g.phaseT > CHECK_SEC || g.checkHz.length >= CHECK_MIN * 3) {
          // after a new-voice check the picture goes on where it was
          const goOn = () => { if (g.recheck) { g.recheck = false; g.phase = "ready"; g.phaseT = 0; g.track.reset(); g.okRun = 0; } else startShape(); };
          if (g.checkHz.length >= CHECK_MIN) {
            const s = [...g.checkHz].sort((a, b) => a - b);
            g.center = s[Math.floor(s.length / 2)];
            g.centerFrom = g.recheck ? "new_voice_check" : "check";
            rememberCenter(g.center);
            ctx.event("voice_check", { center_hz: Math.round(g.center), samples: g.checkHz.length, new_voice: g.recheck || undefined });
            ctx.sfx.success();
            goOn();
          } else if (g.checkTries === 0) {
            g.checkTries = 1; g.checkHz = []; g.phaseT = 0; ctx.sfx.soft(); ctx.say("calAgain");
            ctx.event("voice_check_retry", {});
          } else {
            // still no clear voice: no guessed note; the first moment of colouring sets it
            ctx.event("voice_check", { samples: g.checkHz.length, from_play: true });
            g.fromPlay = []; g.centerFrom = "first_voice";
            goOn();
          }
        }
        return;
      }
      if (g.phase === "ready") { if (g.phaseT > 1.4) { g.phase = "paint"; g.phaseT = 0; sayLine(); } return; }
      if (g.phase === "reveal") {
        if (g.phaseT > 2.4) {
          g.pic++;
          if (g.pic >= L.shapes.length) { g.done = true; return; }
          startShape();
        }
        return;
      }

      // ---- colouring ----
      g.playT += dt;
      let st = null;
      const ln0 = cur();
      if (sensors) {
        const voice = (mic.voiced || mic.speech) && !mic.selfSound;
        let hz = voice && mic.periodic ? mic.pitchHz : null;
        // no voice check result: the first moment of voice sets the middle note (as if on the line's ask)
        if (hz && g.fromPlay) {
          g.fromPlay.push({ hz, exp: expectedNote(ln0, g.range, g.u) });
          if (g.fromPlay.length >= FROM_PLAY_SEC * 30) {
            const c = g.fromPlay.map((p) => p.hz / Math.pow(2, p.exp / 12)).sort((a, b) => a - b);
            g.center = c[c.length >> 1]; g.fromPlay = null; g.track.reset();
            rememberCenter(g.center);
            ctx.event("voice_center_from_play", { center_hz: Math.round(g.center) });
          }
          hz = null;
        }
        // a new voice: the first seconds of voice, against what the lines ask
        if (hz && g.guard) {
          g.guardOff.push(12 * Math.log2(hz / g.center) - expectedNote(ln0, g.range, g.u));
          if ((g.guardT += dt) >= NEW_VOICE_SEC) {
            const off = [...g.guardOff].sort((a, b) => a - b)[g.guardOff.length >> 1];
            g.guard = false;
            if (isNewVoice(g.guardOff)) {
              ctx.event("new_voice", { center_hz: Math.round(g.center), off_semitones: Math.round(off * 10) / 10 });
              g.rechecks++; g.recheck = true; g.phase = "check"; g.phaseT = 0; g.checkHz = []; g.checkTries = 0;
              g.on = false; g.ok = false; g.st = null;
              ctx.sfx.soft(); ctx.say("voiceNewCheck");
              return;
            }
          }
        }
        // further than an octave from the middle note: another voice or a noise, not used
        if (hz && !g.guard && Math.abs(12 * Math.log2(hz / g.center)) > FAR_ST) { g.farT += dt; hz = null; }
        if (hz) {
          g.quietRun = 0;
          g.pushT += dt;
          if (g.pushT >= 0.045 || g.track.est == null) { g.pushT = 0; g.track.push(12 * Math.log2(hz / g.center)); }
          st = g.track.est;
          if (st != null) {
            const hz = g.center * Math.pow(2, st / 12);
            g.lowHz = g.lowHz == null ? hz : Math.min(g.lowHz, hz);
            g.highHz = g.highHz == null ? hz : Math.max(g.highHz, hz);
          }
        } else {
          if (voice && !g.fromPlay) g.whisperT += dt;
          g.quietRun += dt; if (g.quietRun > 0.35) { g.track.reset(); g.ref = null; }
        }
      }
      g.st = st; g.on = st != null;
      const ln = cur();
      if (g.on) {
        g.voiceT += dt; g.silentT = 0; g.lineT += dt;
        // a steady line: the note the voice is on becomes the note to keep; if the voice leaves it for
        // a moment, the note it goes to becomes the new one (the brush waits meanwhile)
        if (ln.kind === "steady") {
          if (g.ref == null) g.ref = st;
          else if (Math.abs(st - g.ref) <= g.steady) { g.ref += (st - g.ref) * 0.03; g.offT = 0; }
          else if ((g.offT += dt) > 0.4) { g.ref = st; g.offT = 0; }
        }
        const way = ln.kind === "high" || ln.kind === "low";
        const fit = voiceFits(ln, st, { range: g.range, band: g.band, steady: g.steady, tol: g.tol, ref: g.ref, u: g.u, base: moveBase(ln.kind, g.last), rise: g.rise });
        g.ok = fit.ok; g.dir = fit.dir;
        g.okRun = fit.ok ? g.okRun + dt : 0;
        // a line up or down: the high or low voice is held a moment before the brush moves
        if (fit.ok) { g.goodT += dt; g.noteSum += st; g.noteN++; if (!way || g.okRun >= HOLD) g.okAt = ctx.time; }
      } else {
        g.ok = false; g.okRun = 0;
        if (!g.fromPlay) g.silentT += dt;
      }
      const moving = g.on && ctx.time - g.okAt < GRACE;
      if (moving) g.u = Math.min(1, g.u + dt / lineSeconds(ln, L.sec));
      // a quiet moment: the line is named again and made a little easier; it never passes by itself
      if (g.on) g.remindT = 0;
      else if (ctx.mode === "sensors" && !(mic && mic.selfSound) && (g.remindT += dt) > REMIND_SEC) {
        g.remindT = 0; g.adaptive.miss(ctx.time); retune(); ctx.event("line_reminder", { kind: ln.kind }); sayLine();
      }
      if (g.u >= 1) nextLine(false);
    };

    g.draw = (c) => {
      const tm = ctx.anim;
      drawRoom(c, tm, ctx.levelIndex);
      const sh = shape();
      if (!sh) return;
      const lines = g.lines.length ? g.lines : linesOf(sh, L.rule);
      const fillK = g.phase === "reveal" ? clamp(g.phaseT / 0.8, 0, 1) : 0;
      drawShape(c, lines, g.phase === "reveal" ? lines.length : g.line, g.u, tm, fillK, sh);
      const ln = g.phase === "paint" || g.phase === "ready" ? lines[g.line] : null;

      // the voice meter: high at the top, low at the bottom, and the part the line needs lit up
      const R = g.range, yOfSt = (st) => lerp(MY1, MY0, clamp(0.5 + st / (2 * R), 0, 1));
      label(c, "🐭", MX, MY0 - 40, { size: 38, shadow: false });
      label(c, "🐻", MX, MY1 + 42, { size: 38, shadow: false });
      if (ln) {
        const col = KIND[ln.kind].color;
        let top = null, bot = null;
        const base = moveBase(ln.kind, g.last);
        if (ln.kind === "high") { bot = Math.max(base + g.rise, Math.min(g.rise, LEAST_ST)); top = Math.max(R, bot + 1); }
        else if (ln.kind === "low") { top = Math.min(base - g.rise, -Math.min(g.rise, LEAST_ST)); bot = Math.min(-R, top - 1); }
        else if (ln.kind === "steady") { const r = g.ref ?? 0; top = r + g.steady; bot = r - g.steady; }
        else { const want = (lerp(ln.a[1], ln.b[1], g.u) - 0.5) * 2 * R; top = want + g.tol * 2 * R; bot = want - g.tol * 2 * R; }
        c.save(); c.globalAlpha = 0.35 + 0.15 * Math.sin(ctx.time * 4); c.fillStyle = col;
        rr(c, MX - 30, yOfSt(top), 60, Math.max(8, yOfSt(bot) - yOfSt(top)), 14); c.fill(); c.restore();
        if (g.st != null) {
          const y = yOfSt(g.st);
          if (g.ok) glow(c, MX, y, 46, "rgba(105,219,124,0.6)");
          c.save(); c.fillStyle = g.ok ? "#69db7c" : "#ffd43b"; c.strokeStyle = "#2b2d42"; c.lineWidth = 3;
          c.beginPath(); c.arc(MX, y, 17, 0, Math.PI * 2); c.fill(); c.stroke(); c.restore();
        }
        // the brush on the line
        const bx = lerp(px(ln.a), px(ln.b), g.u), by = lerp(py(ln.a), py(ln.b), g.u);
        if (g.ok) glow(c, bx, by, 54, "rgba(255,255,255,0.8)");
        c.save(); c.fillStyle = col; c.strokeStyle = "#fff"; c.lineWidth = 4;
        c.beginPath(); c.arc(bx, by, 15 + (g.ok ? Math.sin(ctx.time * 10) * 2 : 0), 0, Math.PI * 2); c.fill(); c.stroke(); c.restore();
        emoji(c, "🖌️", bx + 26, by - 26, 40);
        // what the line asks for, beside the line (on the side away from the middle of the picture),
        // so the brush never passes under it
        const ax = px(ln.a), ay = py(ln.a), dx = px(ln.b) - ax, dy = py(ln.b) - ay, len = Math.hypot(dx, dy) || 1;
        let nx = -dy / len, ny = dx / len;
        const cx0 = (ax + px(ln.b)) / 2, cy0 = (ay + py(ln.b)) / 2;
        if (nx * (cx0 - (AX + AW / 2)) + ny * (cy0 - (AY + AH / 2)) < 0) { nx = -nx; ny = -ny; }
        const mx = cx0 + nx * 46, my = cy0 + ny * 46;
        c.save(); c.fillStyle = "rgba(255,255,255,0.92)"; c.beginPath(); c.arc(mx, my, 28, 0, Math.PI * 2); c.fill(); c.restore();
        label(c, KIND[ln.kind].icon, mx, my, { size: 32, shadow: false });
      }
      // the line's instruction, and a nudge when the voice is not there yet
      if (g.phase === "paint" && ln) {
        let hint = ctx.t(KIND[ln.kind].key);
        if (g.fromPlay) hint = ctx.t("pitchCheck");
        else if (sensors && g.silentT > 2.5) hint = ctx.t("shapeMakeSound");
        else if (sensors && g.whisperT > 2 && !g.on) hint = ctx.t("pitchNoWhisper");
        else if (g.on && !g.ok) hint = ctx.t(g.dir > 0 ? "pitchHigher" : g.dir < 0 ? "pitchLower" : "shapeSteadier");
        c.save(); c.fillStyle = "rgba(255,255,255,0.94)"; rr(c, W / 2 - 330, 22, 660, 64, 32); c.fill(); c.restore();
        label(c, hint, W / 2, 54, { size: 30, color: "#2b2d42", shadow: false, weight: 800 });
      }
      // the picture's name, and a star for every picture finished
      label(c, `${sh.emoji} ${name(shapeId())}`, AX - 40, AY - 30, { size: 28, color: "#2b2d42", shadow: false, align: "left", weight: 800 });
      for (let k = 0; k < L.shapes.length; k++) {
        const x = AX + AW + 30 - (L.shapes.length - 1 - k) * 44;
        const d = g.shapesDone[k];
        if (d) star(c, x, AY - 32, 16, d.coloured === d.total ? "#ffd43b" : "#ced4da", 0);
        else { c.save(); c.fillStyle = k === g.pic ? "#1c7ed6" : "rgba(43,45,66,0.25)"; c.beginPath(); c.arc(x, AY - 32, 9, 0, Math.PI * 2); c.fill(); c.restore(); }
      }
      if (g.phase === "ready") label(c, ctx.t("pitchGetReady"), AX + AW / 2, AY + AH / 2, { size: 54, color: "#1c7ed6", shadow: false, weight: 800 });
      else if (g.phase === "reveal") {
        const k = clamp((g.phaseT - 0.5) / 0.5, 0, 1);
        if (k > 0) emoji(c, sh.emoji, AX + AW / 2, AY + AH / 2, 40 + k * 90);
      } else if (g.phase === "check") {
        c.save(); c.fillStyle = "rgba(20,20,50,0.55)"; c.fillRect(0, 0, W, H); c.restore();
        label(c, ctx.t("pitchCheck"), W / 2, H / 2 - 60, { size: 44, weight: 800 });
        const k = clamp(g.checkHz.length / CHECK_MIN, 0, 1);
        c.save(); c.fillStyle = "rgba(255,255,255,0.3)"; rr(c, W / 2 - 200, H / 2 + 10, 400, 26, 13); c.fill();
        c.fillStyle = "#69db7c"; rr(c, W / 2 - 200, H / 2 + 10, 400 * k, 26, 13); c.fill(); c.restore();
        label(c, "🎤", W / 2, H / 2 + 110, { size: 70, shadow: false });
      }
      vignette(c, 0.15);
    };

    g.hud = () => ({ progress: `${ctx.t("pictures")} ${g.shapesDone.length}/${L.shapes.length}` });

    g.result = () => {
      const sens = ctx.mode === "sensors";
      const total = L.shapes.reduce((a, id) => a + linesOf(SHAPES[id], L.rule).length, 0);
      const coloured = g.log.filter((r) => !r.skipped).length;
      const onTarget = g.voiceT ? g.goodT / g.voiceT : 0;
      const byKind = {};
      for (const r of g.log) {
        const e = (byKind[r.kind] ||= { coloured: 0, total: 0, sec: 0 });
        e.total++; if (!r.skipped) { e.coloured++; e.sec += r.sec; }
      }
      for (const e of Object.values(byKind)) { e.avg_sec = e.coloured ? Math.round((e.sec / e.coloured) * 10) / 10 : null; delete e.sec; }
      const st = g.lowHz && g.highHz ? Math.round(12 * Math.log2(g.highHz / g.lowHz) * 10) / 10 : null;
      return {
        completed: g.shapesDone.length >= L.shapes.length,
        score: scoreShapes(coloured, total, onTarget),
        metrics: {
          rule: L.rule,
          pictures_done: g.shapesDone.length,
          pictures_total: L.shapes.length,
          lines_total: total,
          lines_coloured: coloured,
          lines_skipped: g.log.filter((r) => r.skipped).length,
          on_target_pct: Math.round(onTarget * 100),
          by_kind: byKind,
          middle_note_hz: sens ? Math.round(g.center) : null,
          lowest_hz: sens && g.lowHz ? Math.round(g.lowHz) : null,
          highest_hz: sens && g.highHz ? Math.round(g.highHz) : null,
          pitch_range_semitones: sens ? st : null,
          voiced_time_pct: g.playT ? Math.round((g.voiceT / g.playT) * 100) : 0,
          final_rise_semitones: L.rule === "way" ? Math.round(g.rise * 10) / 10 : null,
          middle_note_from: sens ? g.centerFrom : null,
          new_voice_checks: g.rechecks,
          far_pitch_sec: Math.round(g.farT * 10) / 10,
          final_steady_semitones: Math.round(g.steady * 10) / 10,
          final_range_semitones: Math.round(g.range * 10) / 10,
        },
        summary: [
          { label: ctx.t("pictures"), value: `${g.shapesDone.length}/${L.shapes.length}` },
          { label: ctx.t("shapeColoured"), value: g.shapesDone.filter((d) => d.coloured === d.total).map((d) => SHAPES[d.id].emoji).join(" ") || "–" },
        ],
      };
    };

    return g;
  },
};

export default def;
