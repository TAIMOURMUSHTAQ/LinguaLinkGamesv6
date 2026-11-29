// Version 6.8: Word Garden's sound check (kit/wordscore.js). The decision logic is tested here with
// letter likelihoods built by hand; the model itself is tested on spoken words in the browser
// (tests/e2e/out/score-probe.mjs, tests/e2e/out/garden-probe.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.window = { localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } };

const WS = await import("../js/kit/wordscore.js");
const { setLang, t, STRING_TABLES } = await import("../js/kit/i18n.js");
const { describe } = await import("../js/kit/report.js");

// Frames that clearly say a spelling: each letter for 3 frames with gaps of "nothing" between, with a
// little probability left for every other letter. sure: how sure the model is of each letter.
function framesSaying(word, { sure = 0.9, lead = 4, ab = WS.EN } = {}) {
  const V = 32, rows = [];
  const row = (id) => { const r = new Float32Array(V).fill(Math.log((1 - sure) / (V - 1))); r[id] = Math.log(sure); return r; };
  for (let i = 0; i < lead; i++) rows.push(row(0));
  for (const ch of word) { for (let k = 0; k < 3; k++) rows.push(row(ab.letter[ch])); rows.push(row(0)); }
  for (let i = 0; i < lead; i++) rows.push(row(0));
  const flat = new Float32Array(rows.length * V); rows.forEach((r, i) => flat.set(r, i * V));
  return WS.framesFrom(flat, rows.length, V);
}

test("near misses: the target sound swapped for the sounds children use instead, or left out", () => {
  const cat = WS.nearMisses("[c]at", "k");
  assert.equal(cat.target, "CAT");
  assert.deepEqual(cat.misses.sort(), ["AT", "DAT", "GAT", "TAT"]);
  assert.deepEqual(cat.drops, ["AT"]);
  assert.ok(!WS.nearMisses("[c]at", "k").misses.includes("KAT"), "k is the same sound as c");
  assert.ok(WS.nearMisses("[r]abbit", "r").misses.includes("WABBIT"));
  assert.ok(WS.nearMisses("fi[sh]", "sh").misses.includes("FIS"));
  assert.deepEqual(WS.nearMisses("cat", "k").misses, [], "an unmarked word has no near misses");
  assert.equal(WS.spell("Cat's!"), "CAT'S");
});

test("the decision: right, a clear near miss, or unsure", () => {
  const right = WS.judgeWord(framesSaying("CAT"), "[c]at", "k");
  assert.equal(right.decision, "pass"); assert.equal(right.heard, "cat");
  const tat = WS.judgeWord(framesSaying("TAT"), "[c]at", "k");
  assert.equal(tat.decision, "miss"); assert.equal(tat.swapped, "tat", "it sounded like tat");
  const other = WS.judgeWord(framesSaying("BALL"), "[c]at", "k");
  assert.equal(other.decision, "miss", "another word is not right");
  assert.equal(other.swapped, null, "and is not called a near miss");
  // an unclear recording: every letter equally likely
  const V = 32, T = 30, flat = new Float32Array(T * V).fill(Math.log(1 / V));
  assert.equal(WS.judgeWord(WS.framesFrom(flat, T, V), "[c]at", "k").decision, "unsure");
});

test("the 'th' sounds never get 'try again' by themselves; unmarked words need a close fit", () => {
  assert.equal(WS.judgeWord(framesSaying("FUMB"), "[th]umb", "th").decision, "unsure", "fumb for thumb: a grown-up decides");
  assert.equal(WS.judgeWord(framesSaying("THUMB"), "[th]umb", "th").decision, "pass");
  assert.equal(WS.judgeWord(framesSaying("SUN"), "sun", null).decision, "pass", "unmarked and clear");
  assert.notEqual(WS.judgeWord(framesSaying("SAN"), "sun", null).decision, "pass", "unmarked, another vowel heard: not passed");
});

test("leaving the sound out must win clearly before it counts as a near miss", () => {
  // "at" said clearly: the drop wins by a lot
  assert.equal(WS.judgeWord(framesSaying("AT"), "[c]at", "k").decision, "miss");
  // the first letter faint (as likely as "nothing"): not passed
  const f = framesSaying("CAT");
  for (let i = 4; i < 7; i++) { f[i].lp[WS.EN.letter.C] = Math.log(0.3); f[i].blank = Math.log(0.6); }
  assert.notEqual(WS.judgeWord(f, "[c]at", "k").decision, "pass");
});

test("trimming keeps the spoken part with a little room", () => {
  const a = new Float32Array(16000 * 2); for (let i = 16000; i < 20000; i++) a[i] = Math.sin(i / 5) * 0.5;
  const b = WS.trimSilence(a);
  assert.ok(b.length <= 4000 + 2 * 2400 && b.length > 4000, `kept ${b.length}: the sound and 0.15 s each side`);
  assert.equal(WS.trimSilence(new Float32Array(100)).length, 100, "silence is left as it is");
});

test("Urdu: letters are found by place, Arabic forms are read as Urdu, and an Urdu model is only a pilot", () => {
  assert.equal(WS.markUrdu("کتاب", "ک", "initial"), "[ک]تاب");
  assert.equal(WS.markUrdu("مکان", "ک", "medial"), "م[ک]ان");
  const ab = WS.makeAlphabet({ "<pad>": 0, "|": 1, "ک": 2, "ت": 3, "ا": 4, "ب": 5, "گ": 6, "ی": 7 }, false);
  assert.equal(WS.spell("كتاب", ab), "کتاب", "Arabic kaf is Urdu kaf");
  assert.deepEqual(WS.nearMisses("[ک]تاب", "ک", ab, "ur").misses.sort(), ["تاب", "تتاب", "گتاب"].sort());
  // a pilot model may pass a word but never says "try again" by itself
  const V = 8, rows = [];
  const row = (id) => { const r = new Float32Array(V).fill(Math.log(0.1 / 7)); r[id] = Math.log(0.9); return r; };
  for (const ch of "تتاب") { rows.push(row(ab.letter[ch]), row(ab.letter[ch]), row(0)); }
  const flat = new Float32Array(rows.length * V); rows.forEach((r, i) => flat.set(r, i * V));
  assert.equal(WS.judgeWord(WS.framesFrom(flat, rows.length, V, ab), "[ک]تاب", "ک", { ab, lang: "ur" }).decision, "unsure");
});

test("Word Garden's new messages exist in English and Urdu, and the report names near misses", () => {
  for (const k of ["wc_sound", "wc_loading", "wc_voice", "wc_failed", "unsureCheck", "soundedLike", "wasRight", "r_garden_swaps", "r_garden_noauto", "r_garden_sound"]) {
    assert.ok(STRING_TABLES.en[k] && STRING_TABLES.ur[k], k);
  }
  setLang("en");
  assert.match(t("wc_loading", { p: 40 }), /40%/);
  assert.doesNotMatch(t("wc_voice"), /moves on/, "no longer says the game moves on by itself");
  const lines = describe({ game: "garden", metrics: { clear: 3, items_total: 8, clear_first_try: 2, judged_auto: 6, word_check: "sound", variant: "auto", sounded_like: [{ item: "cat", sounded_like: "tat" }] } });
  assert.ok(lines.some((l) => /tat → cat/.test(l)), lines.join(" | "));
  assert.ok(lines.some((l) => /sound check/.test(l)));
  assert.ok(!lines.some((l) => /online/.test(l)), "never says online for an on-device check");
});
