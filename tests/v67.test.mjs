// Version 6.7: Colour by Voice (a picture coloured line by line with a high, steady or low voice), and
// Animal Moves for tall players (only what each level needs must be seen; the camera zooms in on the
// player and keeps following the same person).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.window = { localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } };

const VP = await import("../js/kit/voiceprofile.js");
const shapes = await import("../js/games/shapes.js");
const pitch = await import("../js/games/pitch.js");
const body = await import("../js/games/body.js");
const { measureBody } = await import("../js/kit/body.js");
const { pickPerson, zoomFor, easeZoom, bodyCenter } = await import("../js/kit/vision.js");
const { byId, GAMES } = await import("../js/games/index.js");
const { setLang, t, gameText, levelText } = await import("../js/kit/i18n.js");
const { describe, therapyValue } = await import("../js/kit/report.js");

const def = shapes.default;

function makeCtx(over = {}) {
  const events = [];
  return {
    W: 1280, H: 720, level: def.levels[0], levelIndex: 0, mode: "touch", mic: null, tracker: null, time: 0, anim: 0, reduced: true,
    config: {}, keys: new Set(), pointer: { x: 0, y: 0, down: false }, variant: null,
    t: (k) => k, say() {}, sfx: new Proxy({}, { get: () => () => {} }), fx: { burst() {}, text() {} }, praise() {}, event: (type, d) => events.push({ type, ...d }), events, setControls(c) { this.controls = c; },
    makeAdaptive: () => ({ step: 0, enabled: false, success() {}, miss() {}, scale: (v) => v, summary: () => ({}), changes: [] }),
    ...over,
  };
}
const mic = () => ({ voiced: false, speech: false, periodic: false, pitchHz: null, selfSound: false, steadyVoice: false });
const sing = (m, hz) => Object.assign(m, { voiced: hz != null, speech: hz != null, periodic: hz != null, pitchHz: hz, steadyVoice: hz != null });

beforeEach(() => { mem.clear(); VP.usePatient(null); pitch.resetVoiceCheck(); });

test("Colour by Voice: a line up is high, across is steady, down is low; later the height is the note", () => {
  assert.equal(shapes.lineKind([0, 0], [0, 1], "way"), "high");
  assert.equal(shapes.lineKind([0, 1], [0.1, 0], "way"), "low");
  assert.equal(shapes.lineKind([0, 0.5], [1, 0.55], "way"), "steady", "almost flat counts as across");
  assert.equal(shapes.lineKind([1, 0.5], [0, 0.5], "way"), "steady", "right to left too");
  assert.equal(shapes.lineKind([0, 0], [0.5, 0.5], "height"), "slideUp");
  assert.equal(shapes.lineKind([0, 0.8], [1, 0.8], "height"), "hold");
  // a house: up the wall, up and down the roof, down the wall, across the floor
  assert.deepEqual(shapes.linesOf(shapes.SHAPES.house, "way").map((l) => l.kind), ["high", "high", "low", "low", "steady"]);
  assert.deepEqual(shapes.linesOf(shapes.SHAPES.box, "way").map((l) => l.kind), ["high", "steady", "low", "steady"]);
  assert.equal(shapes.linesOf(shapes.SHAPES.road, "way").length, 1, "an open picture has no closing line");
  const zig = shapes.linesOf(shapes.SHAPES.zigzag, "way").map((l) => l.kind);
  assert.ok(zig.every((k, i) => k === (i % 2 ? "low" : "high")), "a zigzag swaps high and low");
  // every picture is made of lines and every level's pictures exist
  for (const L of shapes.LEVELS) for (const id of L.shapes) assert.ok(shapes.linesOf(shapes.SHAPES[id], L.rule).length >= 1, id);
  assert.deepEqual(shapes.LEVELS.map((L) => L.rule), ["way", "way", "way", "height", "height"], "simple to advanced");
});

test("Colour by Voice: the voice check of each line", () => {
  const o = { range: 4, band: 0.35, steady: 1, tol: 0.15 };
  const up = { kind: "high", a: [0, 0], b: [0, 1] }, down = { kind: "low", a: [0, 1], b: [0, 0] }, across = { kind: "steady", a: [0, 0.5], b: [1, 0.5] };
  assert.deepEqual(shapes.voiceFits(up, 2, o), { ok: true, dir: 0 });
  assert.deepEqual(shapes.voiceFits(up, 0.5, o), { ok: false, dir: 1 }, "not high enough: go higher");
  assert.deepEqual(shapes.voiceFits(down, -2, o), { ok: true, dir: 0 });
  assert.deepEqual(shapes.voiceFits(down, 0, o), { ok: false, dir: -1 });
  assert.ok(shapes.voiceFits(across, 3, { ...o, ref: 3.4 }).ok, "steady: any note, kept the same");
  assert.ok(!shapes.voiceFits(across, 3, { ...o, ref: 1 }).ok, "a wobble of 2 semitones is not steady");
  // a slide: the note follows the height along the line
  const slide = { kind: "slideUp", a: [0, 0.1], b: [0, 0.9] };
  assert.ok(shapes.voiceFits(slide, -3.2, { ...o, u: 0 }).ok, "starts low");
  assert.ok(!shapes.voiceFits(slide, -3.2, { ...o, u: 1 }).ok, "the end is high");
  assert.equal(shapes.voiceFits(slide, -3.2, { ...o, u: 1 }).dir, 1);
  assert.equal(shapes.scoreShapes(6, 6, 1), 100);
  assert.equal(shapes.scoreShapes(3, 6, 1), 50, "half the lines");
  assert.equal(shapes.scoreShapes(0, 6, 1), 0);
  assert.ok(shapes.scoreShapes(6, 6, 0.5) < 100);
});

// The child's notes from Level 0: 200 to 300 Hz, middle 245 Hz
function playLevel(li, sound) {
  VP.saveVoice({ done: true, pitch: { lo: 200, hi: 300, mid: 245 } });
  const m = mic();
  const ctx = makeCtx({ mode: "sensors", mic: m, level: def.levels[li], levelIndex: li });
  const g = def.create(ctx);
  g.start();
  const dt = 1 / 30;
  for (let i = 0; i < 30 * 240 && !g.done; i++) {
    ctx.time += dt;
    const ln = g.phase === "paint" ? g.lines[g.line] : null;
    sing(m, ln ? sound(ln, g) : null);
    g.update(dt);
  }
  return { g, ctx };
}

test("Colour by Voice: a high, a steady and a low voice colour level 1, with the child's own notes", () => {
  const hz = (st) => 245 * Math.pow(2, st / 12);
  const { g, ctx } = playLevel(0, (ln) => hz({ high: 2.5, low: -2.5, steady: 0.3 }[ln.kind]));
  assert.ok(g.done, "finished");
  const r = g.result();
  assert.equal(r.completed, true);
  assert.equal(r.metrics.lines_total, 6); assert.equal(r.metrics.lines_coloured, 6); assert.equal(r.metrics.lines_skipped, 0);
  assert.ok(r.metrics.on_target_pct >= 90, `on target ${r.metrics.on_target_pct}%`);
  assert.equal(r.metrics.middle_note_hz, 245, "the middle note from Level 0");
  assert.ok(ctx.events.some((e) => e.type === "voice_profile_used"));
  assert.deepEqual(Object.keys(r.metrics.by_kind).sort(), ["high", "low", "steady"]);
  assert.ok(r.score >= 95);
  setLang("en");
  const lines = describe({ game: "shapes", ...r });
  assert.match(lines[0], /6 of 6 lines/);
  assert.equal(therapyValue({ game: "shapes", ...r }), r.metrics.on_target_pct);
});

test("Colour by Voice: the wrong voice never colours, silence never moves on, a grown-up can skip", () => {
  const hz = (st) => 245 * Math.pow(2, st / 12);
  // a low voice for every line: the first line of level 1 (straight road) is steady, so it colours;
  // the pole (up) never does
  const m = mic();
  VP.saveVoice({ done: true, pitch: { lo: 200, hi: 300, mid: 245 } });
  const ctx = makeCtx({ mode: "sensors", mic: m });
  const g = def.create(ctx);
  g.start();
  const run = (sec, f) => { for (let i = 0; i < sec * 30; i++) { ctx.time += 1 / 30; sing(m, f()); g.update(1 / 30); } };
  run(20, () => (g.phase === "paint" ? hz(-2.5) : null));
  assert.equal(g.pic, 1, "on the pole");
  assert.equal(g.u, 0, "a low voice does not colour a line going up");
  run(40, () => null);
  assert.equal(g.pic, 1); assert.equal(g.line, 0, "40 s of silence: still waiting");
  assert.ok(ctx.events.filter((e) => e.type === "line_reminder").length >= 4, "named again after quiet moments");
  ctx.controls.find((c) => c.id === "skip").onTap();
  assert.ok(ctx.events.some((e) => e.type === "line_skipped"));
  assert.equal(g.result().metrics.lines_skipped, 1);
});

test("Colour by Voice: levels 4 and 5 follow the height of each line with a slide of the voice", () => {
  // the voice follows the line: semitones = (height - 0.5) x 2 x range
  const { g } = playLevel(3, (ln, g) => { const y = ln.a[1] + (ln.b[1] - ln.a[1]) * Math.min(1, g.u + 0.02); return 245 * Math.pow(2, ((y - 0.5) * 2 * g.range) / 12); });
  assert.ok(g.done);
  const r = g.result();
  assert.equal(r.metrics.lines_coloured, r.metrics.lines_total);
  assert.ok(r.metrics.by_kind.slideUp && r.metrics.by_kind.slideDown);
  // a voice that stays on the middle note cannot slide up a whole wall
  VP.saveVoice({ done: true, pitch: { lo: 200, hi: 300, mid: 245 } });
  const m = mic(), ctx = makeCtx({ mode: "sensors", mic: m, level: def.levels[3], levelIndex: 3 });
  const g2 = def.create(ctx); g2.start();
  for (let i = 0; i < 30 * 30; i++) { ctx.time += 1 / 30; sing(m, g2.phase === "paint" ? 245 : null); g2.update(1 / 30); }
  assert.equal(g2.line, 0, "the diamond's first line starts low: a voice on the middle note cannot start it");
  assert.equal(g2.u, 0);
});

test("Colour by Voice: no Level 0 means the shared voice check; touch mode colours while dragging", () => {
  const m = mic(), ctx = makeCtx({ mode: "sensors", mic: m });
  const g = def.create(ctx);
  assert.equal(g.phase, "check");
  for (let i = 0; i < 30 * 3; i++) { ctx.time += 1 / 30; sing(m, 180); g.update(1 / 30); }
  assert.equal(g.center, 180);
  assert.equal(pitch.rememberedCenter(), 180, "Voice Painter can use the same check");
  const g2 = def.create(makeCtx({ mode: "sensors", mic: mic() }));
  assert.equal(g2.phase, "ready", "the second game of the visit needs no new check");
  // touch
  const tc = makeCtx();
  const tg = def.create(tc); tg.start();
  for (let i = 0; i < 60; i++) { tc.time += 1 / 30; tg.update(1 / 30); }
  tc.pointer.down = true; tg.onPointer("down", 600, 370);    // the middle: steady
  for (let i = 0; i < 30 * 6; i++) { tc.time += 1 / 30; tg.update(1 / 30); }
  assert.equal(tg.pic, 1, "the road was coloured by holding the finger still");
});

test("Colour by Voice is a full game: registry, Level 0, stickers and Urdu", async () => {
  assert.ok(byId.shapes && GAMES.includes(byId.shapes));
  assert.ok(VP.VOICE_GAMES.includes("shapes"), "Level 0 opens before it");
  const { STICKERS } = await import("../js/kit/progress.js");
  assert.equal(STICKERS.shapes.length, 5);
  setLang("ur");
  for (const f of ["title", "focus", "input", "touch"]) assert.match(gameText(def, f), /[؀-ۿ]/, f);
  for (let i = 0; i < 5; i++) assert.match(levelText(def, i, "name"), /[؀-ۿ]/);
  for (const id of Object.keys(shapes.SHAPES)) assert.match(t("shp_" + id), /[؀-ۿ]/, id);
  for (const k of Object.values(shapes.KIND)) assert.match(t(k.key), /[؀-ۿ]/, k.key);
  setLang("en");
});

// ---------- Animal Moves for tall players ----------
// A body standing straight, 33 points in a 4:3 picture, at a size (1 = fills the picture's height).
function standing(size = 1, cx = 0.5, aspect = 4 / 3, { arms = "down", legs = true } = {}) {
  const P = Array.from({ length: 33 }, () => ({ x: 0, y: 0, v: 0 }));
  const at = (i, dx, dy, v = 1) => { P[i] = { x: cx + (dx * size * (4 / 3)) / aspect, y: 0.5 + dy * size, v }; };
  at(0, 0, -0.38);
  at(11, -0.07, -0.28); at(12, 0.07, -0.28);
  at(23, -0.05, 0); at(24, 0.05, 0);
  if (arms === "up") { at(13, -0.08, -0.42); at(14, 0.08, -0.42); at(15, -0.08, -0.55); at(16, 0.08, -0.55); }
  else { at(13, -0.09, -0.15); at(14, 0.09, -0.15); at(15, -0.09, -0.02); at(16, 0.09, -0.02); }
  if (legs) { at(25, -0.05, 0.22); at(26, 0.05, 0.22); at(27, -0.05, 0.44); at(28, 0.05, 0.44); }
  return { present: true, aspect, points: P };
}

test("Animal Moves: no feet needed; levels 1-3 need hands and hips, 4-5 the knees too", () => {
  assert.deepEqual(body.LEVELS.map(body.framingFor), ["hips", "hips", "hips", "knees", "knees"]);
  const noLegs = measureBody(standing(1, 0.5, 4 / 3, { arms: "up", legs: false }));
  assert.ok(noLegs, "a body cut off at the hips is still measured");
  assert.equal(body.missingFor("reach", noLegs), null, "reaching up needs no legs");
  assert.equal(body.missingFor("squat", noLegs), null);
  assert.equal(body.missingFor("standLeft", noLegs), "seeKnees");
  const p = standing(); p.points[15].v = 0;
  assert.equal(body.missingFor("wings", measureBody(p)), "seeHands");
  assert.equal(body.default.poseHint(body.LEVELS[3]), "standBackKnees");
  assert.equal(body.default.poseHint(body.LEVELS[0]), "standBack");
  setLang("ur"); for (const k of ["standBack", "standBackKnees", "bodySeeHands", "bodySeeKnees"]) assert.match(t(k), /[؀-ۿ]/, k); setLang("en");
});

test("Animal Moves: a wide camera picture measures the same body the same way", () => {
  const a = measureBody(standing(0.8, 0.5, 4 / 3, { arms: "up" })), b = measureBody(standing(0.8, 0.5, 16 / 9, { arms: "up" }));
  for (const k of ["torso", "lean", "lWristUp", "rWristUp", "lWristOut", "lKneeDrop"]) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, `${k}: ${a[k]} vs ${b[k]}`);
});

test("Animal Moves: Buddy is the same size near or far from the camera", () => {
  let near = null, far = null;
  for (let i = 0; i < 200; i++) { near = body.buddyView(standing(0.9), near); far = body.buddyView(standing(0.3, 0.3, 16 / 9), far); }
  const shoulders = (v, pose) => Math.abs(pose.points[11].x - pose.points[12].x) * v.sc * v.a;
  assert.ok(Math.abs(shoulders(near, standing(0.9)) - shoulders(far, standing(0.3, 0.3, 16 / 9))) < 2, "same width in pixels");
  const fp = standing(0.3, 0.3, 16 / 9).points, hipX = (fp[23].x + fp[24].x) / 2;
  assert.ok(Math.abs(far.ox + (hipX - 0.5) * far.sc * far.a - 640) < 2, "in the middle of the screen, though the player stands to one side");
});

test("Animal Moves: the camera follows one person and zooms in on a player standing far back", () => {
  // raw camera points use `visibility`; a near player and someone small behind them
  const raw = (pose) => pose.points.map((p) => ({ x: 1 - p.x, y: p.y, visibility: p.v }));
  const child = raw(standing(0.35, 0.3, 16 / 9)), passer = raw(standing(0.6, 0.75, 16 / 9));
  assert.equal(pickPerson([child, passer], null), passer, "at first: the biggest person");
  const lock = bodyCenter(child);
  assert.equal(pickPerson([passer, child], lock), child, "then: the same person, even when someone bigger walks past");
  const z = zoomFor(child, 16 / 9);
  assert.ok(z && z.s < 0.85 && z.s >= 0.4, "a far player is zoomed in on");
  const c = bodyCenter(child);
  assert.ok(c.x > z.x && c.x < z.x + z.s && c.y > z.y && c.y < z.y + z.s, "the player is inside the zoom");
  const up = raw(standing(0.35, 0.3, 16 / 9, { arms: "up" }));
  assert.ok(z.y <= Math.min(up[15].y, up[16].y), "with room above for the hands reaching up");
  assert.equal(zoomFor(raw(standing(0.95, 0.5, 16 / 9)), 16 / 9), null, "a near player: the whole picture");
  let e = null; for (let i = 0; i < 60; i++) e = easeZoom(e, z); assert.ok(Math.abs(e.s - z.s) < 1e-6);
  for (let i = 0; i < 80; i++) e = easeZoom(e, null); assert.equal(e, null, "back to the whole picture when not needed");
});
