// Word Garden's sound check: did the child say the word, with its sound, or a near miss?
//
// A speech-to-text model writes the most likely real word, so it often "hears" cat when a child says
// "tat": it hides exactly the mistakes a sound check is for. This check works the other way round:
// a letter model (wav2vec2, a "CTC" model, run on the device by Transformers.js) gives, for every 20 ms
// of the recording, how likely each letter is. From those, the check measures how well the recording
// fits the target word and how well it fits each near miss: the same word with the target sound swapped
// for the sounds children often use instead (cat: tat, gat, dat) or left out (at). This is the usual way
// pronunciation is scored ("goodness of pronunciation"), and the model has no list of real words that
// could pull "tat" back to "cat". The result is one of three: right, a clear near miss, or unsure (a
// grown-up decides), so the check never guesses.
//
// English: wav2vec2-base-960h (Apache-2.0), its 4-bit version (bnb4, 85 MB): it hears short words almost
// exactly as the full 378 MB model does, while the 8-bit version (95 MB) misses most short words (tested
// on spoken words, tests/e2e/out/score-probe.mjs).
// Urdu: ready for an Urdu letter model (see models/README.md): it is used only if its folder is there,
// and until it has been tested with real children it only says "right" or leaves it to a grown-up.
// The models are served from our own server; the audio never leaves the device.

// ---------- near misses ----------
// For each sound: the sounds children commonly say instead (fronting, stopping, gliding, lisping...),
// spelled as they would be written, and "" for leaving the sound out.
export const SWAPS = {
  p: ["b", "t", "f", ""], b: ["p", "d", "m", ""], t: ["d", "k", "p", ""], d: ["t", "g", "b", ""],
  k: ["t", "g", "d", ""], g: ["d", "k", "b", ""], f: ["p", "s", "th", ""], v: ["b", "f", "w", ""],
  s: ["t", "th", "sh", ""], z: ["d", "s", "th", ""], sh: ["s", "ch", "t", ""], zh: ["z", "j", "sh"],
  h: ["", "k"], m: ["n", "b", ""], n: ["m", "d", ""], ng: ["n", "g"], l: ["w", "y", "r", ""],
  r: ["w", "l", "y", ""], w: ["r", "l", "v"], y: ["l", "w", ""], ch: ["t", "sh", "s", ""],
  j: ["d", "z", "ch", ""], th: ["f", "t", "s"], dh: ["d", "v", "z"],
};
// Sounds that sound alike when spelled differently (c and k, ck): never a near miss of each other.
const SAME = { k: ["k", "c", "ck", "q"], s: ["s", "c", "ss"], z: ["z", "s"], j: ["j", "g", "dg"], f: ["f", "ph"] };
// Urdu: for each letter, the letters children commonly say instead, and "" for leaving it out.
export const SWAPS_UR = {
  "ک": ["ت", "گ", ""], "گ": ["د", "ک", ""], "ر": ["ل", "و", ""], "ڑ": ["ر", "ڈ", ""], "س": ["ت", "ش", ""],
  "ش": ["س", "چ", ""], "ز": ["ج", "س", ""], "چ": ["ت", "ش", ""], "ج": ["د", "ز", ""], "ٹ": ["ت", "ک"],
  "ڈ": ["د", "گ"], "ت": ["ٹ", "ک"], "د": ["ڈ", "گ"], "ل": ["و", "ر", ""], "ف": ["پ", ""], "خ": ["ک", "ح"],
  "غ": ["گ", ""], "ق": ["ک"], "پ": ["ب", "ف"], "ب": ["پ", "م"], "م": ["ب", "ن"], "ن": ["م", "د"],
};

// ---------- the languages ----------
// The English model's letters (its vocab.json): 0 <pad> (the "nothing" token), 4 "|" (a gap between
// words), the others letters and the apostrophe. Other models bring their own vocab.json.
export const VOCAB = { "<pad>": 0, "<s>": 1, "</s>": 2, "<unk>": 3, "|": 4, E: 5, T: 6, A: 7, O: 8, N: 9, I: 10, H: 11, S: 12, R: 13, D: 14, L: 15, U: 16, M: 17, W: 18, C: 19, F: 20, G: 21, Y: 22, P: 23, B: 24, V: 25, K: 26, "'": 27, X: 28, J: 29, Q: 30, Z: 31 };
export const LANGS = {
  en: { dir: "wav2vec2-base-960h-ONNX", dtype: "bnb4", upper: true, swaps: SWAPS, same: SAME, pilot: false },
  ur: { dir: "wav2vec2-urdu-ONNX", dtype: "bnb4", upper: false, swaps: SWAPS_UR, same: {}, pilot: true },
};
// One of these per language and model: the vocabulary, and which tokens mean "nothing".
export function makeAlphabet(vocab, upper = true) {
  const letter = {};
  const blank = [];
  for (const [k, v] of Object.entries(vocab)) {
    if (/^<.*>$/.test(k) || k === "|" || k === " ") blank.push(v);
    else letter[k] = v;
  }
  return { vocab, letter, blank, upper, names: Object.fromEntries(Object.entries(vocab).map(([k, v]) => [v, k])), gap: vocab["|"] ?? -1 };
}
export const EN = makeAlphabet(VOCAB, true);

// Urdu letters that are written in more than one way (Arabic and Urdu forms): one form each.
const URDU_FORMS = { "ي": "ی", "ى": "ی", "ك": "ک", "ه": "ہ", "ة": "ہ", "ۀ": "ہ", "أ": "ا", "إ": "ا", "آ": "آ" };
// The letters of a word the model knows, in its alphabet ("Cat!" → "CAT").
export function spell(s, ab = EN) {
  let x = String(s).normalize("NFC").replace(/[ً-ٰٟ]/g, "");   // Urdu short-vowel marks
  if (ab.upper) x = x.toUpperCase();
  return [...x].map((ch) => (ab.letter[ch] != null ? ch : ab.letter[URDU_FORMS[ch]] != null ? URDU_FORMS[ch] : ch === " " ? " " : "")).join("").replace(/ +/g, " ").trim();
}

// The target spelling and its near misses, from a marked word ("[c]at") and its sound. Without a mark
// (custom words), only the target is scored, and the check is stricter.
export function nearMisses(marked, sound, ab = EN, lang = "en") {
  const L = LANGS[lang] || LANGS.en;
  const m = /^(.*?)\[(.+?)\](.*)$/.exec(String(marked));
  const plain = String(marked).replace(/[[\]]/g, "");
  const target = spell(plain, ab);
  if (!m || !L.swaps[sound]) return { target, misses: [], drops: [] };
  const [, pre, , post] = m;
  const same = new Set((L.same[sound] || [sound]).map((x) => spell(x, ab)));
  const out = new Set(), drops = new Set();
  for (const sw of L.swaps[sound]) {
    if (sw && same.has(spell(sw, ab))) continue;
    const w = spell(pre + sw + post, ab);
    if (w && w !== target) { out.add(w); if (!sw) drops.add(w); }
  }
  return { target, misses: [...out], drops: [...drops] };
}

// Urdu words are not marked (the letters join): the letter is found at its place in the word (start,
// middle or end) and marked for the check only.
export function markUrdu(word, letter, position) {
  const w = String(word);
  if (!letter || !w.includes(letter)) return w;
  let i = -1;
  if (position === "initial") i = w.indexOf(letter) === 0 ? 0 : -1;
  else if (position === "final") { i = w.lastIndexOf(letter); if (i < w.length - 2) i = -1; }
  else { i = w.indexOf(letter, 1); if (i >= w.length - 1) i = -1; }
  if (i < 0) i = w.indexOf(letter);
  return w.slice(0, i) + "[" + letter + "]" + w.slice(i + letter.length);
}

// ---------- scoring ----------
const lse = (a, b) => (a === -Infinity ? b : b === -Infinity ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b)));

// Per frame: log probabilities of each letter, and of "nothing" (blank, gaps and the other non-letter
// tokens together). logits: Float32Array of T x V.
export function framesFrom(logits, T, V, ab = EN) {
  const frames = [];
  for (let t = 0; t < T; t++) {
    const row = logits.subarray ? logits.subarray(t * V, t * V + V) : logits.slice(t * V, t * V + V);
    let mx = -Infinity; for (let v = 0; v < V; v++) mx = Math.max(mx, row[v]);
    let sum = 0; for (let v = 0; v < V; v++) sum += Math.exp(row[v] - mx);
    const lz = mx + Math.log(sum);
    const lp = new Float32Array(V); for (let v = 0; v < V; v++) lp[v] = row[v] - lz;
    let blank = -Infinity; for (const v of ab.blank) if (v < V) blank = lse(blank, lp[v]);
    frames.push({ lp, blank });
  }
  return frames;
}

// How likely the recording is to be this spelling (CTC forward score, natural log). Spaces are gaps.
export function fitScore(frames, word, ab = EN) {
  const ids = [...String(word).replace(/ +/g, "")].map((ch) => ab.letter[ch]).filter((x) => x != null);
  if (!ids.length || !frames.length) return -Infinity;
  const S = ids.length * 2 + 1;           // nothing, l1, nothing, l2, ..., nothing
  const lab = (s) => (s % 2 ? ids[(s - 1) >> 1] : -1);
  let a = new Float64Array(S).fill(-Infinity), b = new Float64Array(S);
  const e = (f, s) => (lab(s) < 0 ? f.blank : f.lp[lab(s)]);
  a[0] = e(frames[0], 0); a[1] = e(frames[0], 1);
  for (let t = 1; t < frames.length; t++) {
    const f = frames[t];
    for (let s = 0; s < S; s++) {
      let v = a[s];
      if (s > 0) v = lse(v, a[s - 1]);
      if (s > 1 && lab(s) >= 0 && lab(s) !== lab(s - 2)) v = lse(v, a[s - 2]);
      b[s] = v + e(f, s);
    }
    [a, b] = [b, a];
  }
  return lse(a[S - 1], a[S - 2]);
}

// What the model hears, letter by letter (the most likely token in each frame, repeats and "nothing"
// removed): for the grown-ups' report.
export function heardText(frames, ab = EN) {
  let out = "", prev = -1;
  for (const f of frames) {
    let best = 0, bv = -Infinity;
    for (let v = 0; v < f.lp.length; v++) if (f.lp[v] > bv) { bv = f.lp[v]; best = v; }
    if (best !== prev) { if (best === ab.gap) out += " "; else if (!ab.blank.includes(best)) out += ab.names[best] || ""; }
    prev = best;
  }
  out = out.replace(/ +/g, " ").trim();
  return ab.upper ? out.toLowerCase() : out;
}

// The best any spelling could do: the most likely letter or nothing in every frame.
function freeScore(frames, ab = EN) {
  let s = 0;
  const letters = Object.values(ab.letter);
  for (const f of frames) { let m = f.blank; for (const v of letters) if (v < f.lp.length) m = Math.max(m, f.lp[v]); s += m; }
  return s;
}

// The decision, one of three:
//   "pass":   the target fits clearly better than every near miss, and fits the recording well;
//   "miss":   a near miss fits clearly better than the target and fits the recording well itself (the
//             child said "tat" for "cat"; leaving the sound out must win by more, because a shorter
//             spelling fits an unclear recording easily), or the target is far behind a near miss
//             (beaten), or it fits the recording very badly (lost: another word);
//   "unsure": neither is clear (a noisy room, a voice unlike the model's): a grown-up decides.
// margin: how much better (natural log) one spelling must fit than the others. fit: how far below the
// best any spelling could do a spelling may be, per letter, and still count as fitting. Set on spoken
// test words (tests/e2e/out/score-probe.mjs).
export const DEFAULTS = { margin: 2, fit: 2.5, dropMargin: 4, beaten: 3, lost: 4.5, alone: 1 };
// "th" and the like are spelled very differently from how close they sound to "f", "s" or "z", so the
// letter model is least sure of them: for these sounds the check never says "try again" by itself.
export const GENTLE = ["th", "dh", "zh"];
export function judgeWord(frames, marked, sound, opts = {}) {
  const { margin, fit, dropMargin, beaten, lost, alone, ab = EN, lang = "en" } = { ...DEFAULTS, ...opts };
  const { target, misses, drops } = nearMisses(marked, sound, ab, lang);
  const heard = heardText(frames, ab);
  const free = freeScore(frames, ab);
  const per = (w, score) => (score - free) / Math.max(1, [...String(w)].filter((ch) => ch !== " ").length);
  const t = fitScore(frames, target, ab);
  const tFit = per(target, t);
  const scores = misses.map((w) => { const score = fitScore(frames, w, ab); return { word: w, score, fit: per(w, score), drop: drops.includes(w) }; });
  const best = scores.reduce((m, x) => (x.score > m.score ? x : m), { word: null, score: -Infinity, fit: -Infinity, drop: false });
  const lead = t - best.score;
  const swap = !!best.word && best.fit >= -fit && -lead >= (best.drop ? dropMargin : margin);
  let decision = "unsure";
  if (!Number.isFinite(t)) decision = "unsure";
  else if (misses.length ? tFit >= -fit && lead >= margin : tFit >= -alone) decision = "pass";
  // an Urdu model still being tried out, and the "th" sounds, never say "try again" by themselves
  else if ((LANGS[lang] && LANGS[lang].pilot) || GENTLE.includes(sound)) decision = "unsure";
  else if (swap || (misses.length && -lead >= beaten) || tFit < -lost) decision = "miss";
  return {
    decision, ok: decision === "pass", heard, target: ab.upper ? target.toLowerCase() : target,
    lead: Number.isFinite(lead) ? Math.round(lead * 10) / 10 : null,
    fit_per_letter: Number.isFinite(tFit) ? Math.round(tFit * 10) / 10 : null,
    closest_miss: best.word ? (ab.upper ? best.word.toLowerCase() : best.word) : null,
    // what the child said instead, when that is clear (for the child: "it sounded like tat")
    swapped: decision === "miss" && swap ? (ab.upper ? best.word.toLowerCase() : best.word) : null,
  };
}

// Only the spoken part, with 0.15 s on each side: long silence around a short word makes the model
// less sure of it, and makes the check slower.
export function trimSilence(a, pad = 2400) {
  let peak = 0; for (let i = 0; i < a.length; i++) peak = Math.max(peak, Math.abs(a[i]));
  if (!(peak > 0)) return a;
  const th = peak * 0.05;
  let s = 0; while (s < a.length && Math.abs(a[s]) < th) s++;
  let e = a.length - 1; while (e > s && Math.abs(a[e]) < th) e--;
  return a.subarray ? a.subarray(Math.max(0, s - pad), Math.min(a.length, e + pad)) : a.slice(Math.max(0, s - pad), Math.min(a.length, e + pad));
}

// ---------- the models ----------
const TRANSFORMERS_URL = new URL("../../vendor/transformers/transformers.web.min.js", import.meta.url).href;
const ORT_DIR = new URL("../../vendor/onnxruntime/", import.meta.url).href;
const MODELS_DIR = new URL("../../models/", import.meta.url).href;
export const SCORE_MODEL = LANGS.en.dir;

const loaded = {};      // lang -> Promise<{T, model, ab}>
const progress = {};    // lang -> 0..1
const listeners = {};   // lang -> Set of onProgress
export function scoreProgress(lang = "en") { return progress[lang] || 0; }

// Is there a model for this language on the server? (Urdu: only once someone has added one.)
const present = {};
export function hasScorer(lang = "en") {
  if (!LANGS[lang]) return Promise.resolve(false);
  if (lang === "en") return Promise.resolve(true);
  present[lang] ||= fetch(MODELS_DIR + LANGS[lang].dir + "/vocab.json", { method: "GET", cache: "no-store" }).then((r) => r.ok).catch(() => false);
  return present[lang];
}

// The model runs in a background thread (wordscore-worker.js), so the game's drawing and its voice
// detector are never held up and the check is quicker. If a browser cannot start the thread, it runs
// on the page instead. run(x) gives {data, dims} of the letter scores for normalised audio x.
const WORKER_URL = new URL("./wordscore-worker.js", import.meta.url).href;
let worker = null, nextId = 1;
const waiting = new Map();          // id -> {resolve, reject}
const workerLoads = {};             // lang -> {resolve, reject}
function getWorker() {
  if (worker || typeof Worker === "undefined") return worker;
  try {
    worker = new Worker(WORKER_URL, { type: "module" });
    worker.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === "progress") { const ls = listeners[m.lang]; progress[m.lang] = m.p; if (ls) for (const fn of ls) { try { fn(m.p); } catch {} } }
      else if (m.type === "ready") { const w = workerLoads[m.lang]; if (w) { delete workerLoads[m.lang]; w.resolve(); } }
      else if (m.type === "logits") { const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w.resolve({ data: m.data, dims: m.dims }); } }
      else if (m.type === "error") {
        if (m.id != null && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); w.reject(new Error(m.message)); }
        else if (workerLoads[m.lang]) { const w = workerLoads[m.lang]; delete workerLoads[m.lang]; w.reject(new Error(m.message)); }
      }
    };
    worker.onerror = (e) => {
      const err = new Error("worker: " + ((e && e.message) || "failed"));
      for (const w of Object.values(workerLoads)) w.reject(err);
      for (const w of waiting.values()) w.reject(err);
      for (const k of Object.keys(workerLoads)) delete workerLoads[k];
      waiting.clear();
      try { worker.terminate(); } catch {}
      worker = false;                // do not try the thread again this visit
    };
  } catch { worker = false; }
  return worker;
}

async function loadInWorker(lang) {
  const w = getWorker();
  if (!w) throw new Error("no-worker");
  const L = LANGS[lang];
  await new Promise((resolve, reject) => {
    workerLoads[lang] = { resolve, reject };
    w.postMessage({ type: "load", lang, dir: L.dir, dtype: L.dtype, transformersUrl: TRANSFORMERS_URL, ortDir: ORT_DIR, modelsDir: MODELS_DIR });
  });
  return (x) => new Promise((resolve, reject) => {
    if (!worker) return reject(new Error("worker-stopped"));
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ type: "run", lang, id, audio: x }, [x.buffer]);
  });
}

async function loadInPage(lang, tell) {
  const L = LANGS[lang];
  const T = await import(TRANSFORMERS_URL);
  T.env.allowRemoteModels = false;          // never fetch from the internet
  T.env.allowLocalModels = true;
  T.env.localModelPath = MODELS_DIR;
  const onnx = T.env.backends && T.env.backends.onnx;
  if (onnx && onnx.wasm) { onnx.wasm.wasmPaths = ORT_DIR; onnx.wasm.numThreads = 1; onnx.wasm.proxy = false; }
  const files = {};
  const model = await T.AutoModelForCTC.from_pretrained(L.dir, {
    dtype: L.dtype, device: "wasm",
    progress_callback: (p) => {
      if (p && p.file && typeof p.loaded === "number" && p.total) {
        files[p.file] = [p.loaded, p.total];
        const v = Object.values(files), got = v.reduce((a, x) => a + x[0], 0), all = v.reduce((a, x) => a + x[1], 0);
        tell(Math.min(0.99, all ? got / all : 0));
      }
    },
  });
  // the first run of a model is several times slower than the next ones (the engine prepares
  // itself): one run on half a second of silence now, so the child's first word is checked quickly
  try { await model({ input_values: new T.Tensor("float32", new Float32Array(8000), [1, 8000]) }); } catch {}
  return async (x) => { const out = await model({ input_values: new T.Tensor("float32", x, [1, x.length]) }); return { data: out.logits.data, dims: out.logits.dims }; };
}

// Load (once a visit) the letter model of a language. onProgress(0..1) while it downloads.
export function loadScorer(lang = "en", onProgress = null) {
  const L = LANGS[lang];
  if (!L) return Promise.reject(new Error("no-model-for-" + lang));
  const ls = (listeners[lang] ||= new Set());
  if (onProgress) { ls.add(onProgress); try { onProgress(progress[lang] || 0); } catch {} }
  if (!loaded[lang]) {
    const tell = (p) => { progress[lang] = p; for (const fn of ls) { try { fn(p); } catch {} } };
    loaded[lang] = (async () => {
      const vocab = lang === "en" ? VOCAB : await (await fetch(MODELS_DIR + L.dir + "/vocab.json")).json();
      let run, where = "worker";
      try { run = await loadInWorker(lang); }
      catch { where = "page"; run = await loadInPage(lang, tell); }
      tell(1);
      return { run, where, ab: makeAlphabet(vocab, L.upper) };
    })().catch((e) => { delete loaded[lang]; tell(0); throw e; });
  }
  return loaded[lang];
}
export const warmScorer = (lang = "en") => loadScorer(lang).catch(() => null);

// The letter likelihoods for 16 kHz mono audio.
export async function framesFor(audio, lang = "en") {
  const { run, ab } = await loadScorer(lang);
  const audio16k = trimSilence(audio);
  // the model expects audio with mean 0 and variance 1; a quiet recording is lifted the same way
  let mean = 0; for (let i = 0; i < audio16k.length; i++) mean += audio16k[i]; mean /= audio16k.length || 1;
  let v = 0; for (let i = 0; i < audio16k.length; i++) v += (audio16k[i] - mean) ** 2;
  const sd = Math.sqrt(v / (audio16k.length || 1)) + 1e-7;
  const x = new Float32Array(audio16k.length); for (let i = 0; i < x.length; i++) x[i] = (audio16k[i] - mean) / sd;
  const out = await run(x);
  const [, Tn, V] = out.dims;
  return { frames: framesFrom(out.data, Tn, V, ab), ab };
}

// Score one try: the recording (16 kHz) against a marked word and its sound.
export async function scoreWord(audio16k, marked, sound, opts = {}, lang = "en") {
  const { frames, ab } = await framesFor(audio16k, lang);
  return judgeWord(frames, marked, sound, { ...opts, ab, lang });
}

// A listener with the same shape as speech.js WordListener, for Word Garden: start() when the game
// listens, finish() when the child has stopped speaking; then onScored(result).
//   getAudio(from): the try as 16 kHz audio; item(): {word (marked), sound}.
//   onEmpty: nothing to check (too short or silent): the game listens again without counting a try.
export class ScoreListener {
  constructor({ lang = "en", item, getAudio, mark = () => null, onScored, onEmpty = null }) {
    Object.assign(this, { lang, item, getAudio, mark, onScored, onEmpty });
    this.running = false; this.broken = false; this.busy = false; this.empties = 0;
  }
  start() { this.running = true; this.heardSound = true; this.from = this.mark(); }
  stop() { this.running = false; }
  watch() {}
  async finish() {
    if (!this.running || this.busy) return;
    this.running = false; this.busy = true;
    try {
      const audio = await this.getAudio(this.from);
      let peak = 0; if (audio) for (let i = 0; i < audio.length; i++) peak = Math.max(peak, Math.abs(audio[i]));
      if (!audio || audio.length < 3200 || peak < 0.003) {
        this.busy = false;
        if (this.onEmpty && ++this.empties < 2) { this.onEmpty(); return; }
        this.empties = 0;
        this.onScored({ decision: "unsure", heard: "", empty: true });
        return;
      }
      this.empties = 0;
      this.lastAudio = audio;     // the last try only, in memory (for tests and diagnosis), never stored
      const it = this.item();
      const t0 = performance.now();
      const r = await scoreWord(audio, it.word, it.sound, {}, this.lang);
      r.ms = Math.round(performance.now() - t0);
      this.busy = false;
      this.onScored(r);
    } catch (e) {
      this.error = String((e && e.message) || e); this.broken = true; this.busy = false;
      this.onScored({ decision: "unsure", heard: "", error: this.error });
    }
  }
}
