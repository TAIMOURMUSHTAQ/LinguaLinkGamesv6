// On-device word recognition for Word Garden (English): Moonshine Tiny (MIT, Useful Sensors), run by
// Transformers.js (Apache-2.0) on ONNX Runtime Web (MIT). Model and code are served from our own server
// (models/moonshine-tiny-ONNX, vendor/), no API key, and the child's audio never leaves the device.
//
// The game records each try (it already does, for "Listen back"); when the child has finished the
// word, the recording is turned into 16 kHz audio and transcribed. Word Garden then judges the text
// with the same rules as before (speech.js judgeAlternatives: sound-alike spellings count).
const TRANSFORMERS_URL = new URL("../../vendor/transformers/transformers.web.min.js", import.meta.url).href;
const ORT_DIR = new URL("../../vendor/onnxruntime/", import.meta.url).href;
const MODELS_DIR = new URL("../../models/", import.meta.url).href;
export const WORD_MODEL = "moonshine-tiny-ONNX";

let pipePromise = null;
// Load (once) the recogniser. onProgress(0..1) while the model downloads.
export function loadWords(onProgress = () => {}) {
  if (!pipePromise) {
    pipePromise = (async () => {
      const T = await import(TRANSFORMERS_URL);
      T.env.allowRemoteModels = false;          // never fetch from the internet
      T.env.allowLocalModels = true;
      T.env.localModelPath = MODELS_DIR;
      const onnx = T.env.backends && T.env.backends.onnx;
      if (onnx && onnx.wasm) { onnx.wasm.wasmPaths = ORT_DIR; onnx.wasm.numThreads = 1; onnx.wasm.proxy = false; }
      const files = {};
      return T.pipeline("automatic-speech-recognition", WORD_MODEL, {
        dtype: "q8", device: "wasm",
        progress_callback: (p) => {
          if (p && p.file && typeof p.loaded === "number" && p.total) { files[p.file] = p.loaded / p.total; const v = Object.values(files); onProgress(v.reduce((a, b) => a + b, 0) / Math.max(v.length, 2)); }
        },
      });
    })().catch((e) => { pipePromise = null; throw e; });
  }
  return pipePromise;
}
export const warmWords = () => loadWords().catch(() => null);

// Mono 16 kHz Float32Array from any audio buffer (linear interpolation; a word is short).
export function to16k(samples, rate) {
  if (rate === 16000) return Float32Array.from(samples);
  const n = Math.floor((samples.length * 16000) / rate), out = new Float32Array(n), r = rate / 16000;
  for (let i = 0; i < n; i++) { const x = i * r, k = Math.floor(x), f = x - k; out[i] = (samples[k] || 0) * (1 - f) + (samples[k + 1] || 0) * f; }
  return out;
}

// Decode a recorded try (a Blob from MediaRecorder) into 16 kHz mono audio.
export async function blobTo16k(blob, audioCtx) {
  const buf = await blob.arrayBuffer();
  const ctx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  const audio = await ctx.decodeAudioData(buf.slice(0));
  const ch = audio.numberOfChannels > 1 ? (() => { const a = audio.getChannelData(0), b = audio.getChannelData(1), m = new Float32Array(a.length); for (let i = 0; i < a.length; i++) m[i] = (a[i] + b[i]) / 2; return m; })() : audio.getChannelData(0);
  return to16k(ch, audio.sampleRate);
}

// Transcribe 16 kHz audio. Returns the text ("" for nothing heard).
export async function transcribe(audio16k) {
  const pipe = await loadWords();
  // a quiet recording is lifted so the model hears it as well as a loud one
  let peak = 0; for (let i = 0; i < audio16k.length; i++) peak = Math.max(peak, Math.abs(audio16k[i]));
  const a = peak > 0.001 && peak < 0.5 ? audio16k.map((v) => v * (0.5 / peak)) : audio16k;
  const out = await pipe(a, { max_new_tokens: 16 });
  return String((out && out.text) || "").trim();
}

// A listener with the same shape as speech.js WordListener, for Word Garden: start() when the game
// listens, finish() when the child has stopped speaking; then onHeard([text], true).
// getAudio() resolves to the recorded try as 16 kHz audio (the game stops its recorder first).
export class ModelListener {
  // onEmpty: nothing recognisable was heard; the game listens again without counting a try (only the
  // second empty result in a row is passed on as a miss).
  constructor({ onHeard, getAudio, mark = () => null, onEmpty = null }) { this.onHeard = onHeard; this.getAudio = getAudio; this.mark = mark; this.onEmpty = onEmpty; this.empties = 0; this.running = false; this.broken = false; this.busy = false; }
  start() { this.running = true; this.heardSound = true; this.from = this.mark(); }
  stop() { this.running = false; }
  watch() {}   // the browser recogniser can hang and is watched; this one cannot
  async finish() {
    if (!this.running || this.busy) return;
    this.running = false; this.busy = true;
    try {
      const audio = await this.getAudio(this.from);
      const text = audio && audio.length > 1600 ? await transcribe(audio) : "";
      let peak = 0; if (audio) for (let i = 0; i < audio.length; i++) peak = Math.max(peak, Math.abs(audio[i]));
      this.last = { samples: audio ? audio.length : 0, peak: Math.round(peak * 1000) / 1000, text };
      if (!text && this.onEmpty && ++this.empties < 2) { this.busy = false; this.onEmpty(); return; }
      this.empties = 0;
      this.onHeard(text ? [text] : [], true);
    } catch (e) { this.error = String((e && e.message) || e); this.broken = true; this.onHeard([], true); }
    this.busy = false;
  }
}
