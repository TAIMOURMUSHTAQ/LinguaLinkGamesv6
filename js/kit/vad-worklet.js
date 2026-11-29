// Audio worklet for the voice activity detector (vad.js): turns the microphone's audio into 16 kHz
// chunks of 512 samples (32 ms), the size Silero VAD expects, and posts each chunk to the page.
// The same 16 kHz audio is what Word Garden's sound check listens to, so it is made carefully: a
// windowed-sinc low-pass (63 taps, cut at 7.2 kHz) before the samples are taken, so the short, sharp
// sounds that start words ("t" in "tat") are kept as they are and not folded into noise. (A one-pole
// filter was used before; it let "tat" through as something nearer "chant".)
// Runs on the audio thread; nothing is stored or sent anywhere.
function lowPass(rate, cut = 7200, n = 63) {
  const h = new Float32Array(n), m = (n - 1) / 2;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x = i - m;
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (n - 1));   // Blackman
    const v = (x === 0 ? (2 * cut) / rate : Math.sin((2 * Math.PI * cut * x) / rate) / (Math.PI * x)) * w;
    h[i] = v; sum += v;
  }
  for (let i = 0; i < n; i++) h[i] /= sum;
  return h;
}

class VadResampler extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;  // input samples per output sample (3 at 48 kHz)
    this.pos = 0;                      // position in the input stream of the next output sample
    this.prev = 0;
    this.chunk = new Float32Array(512);
    this.n = 0;
    // at 16 kHz or below there is nothing to remove
    this.taps = sampleRate > 16000 ? lowPass(sampleRate, Math.min(7200, sampleRate * 0.45)) : null;
    if (this.taps) { this.hist = new Float32Array(this.taps.length); this.hi = 0; }
  }
  filter(v) {
    if (!this.taps) return v;
    const h = this.taps, b = this.hist, n = h.length;
    b[this.hi] = v;
    let s = 0, j = this.hi;
    for (let k = 0; k < n; k++) { s += h[k] * b[j]; j = j === 0 ? n - 1 : j - 1; }
    this.hi = this.hi + 1 === n ? 0 : this.hi + 1;
    return s;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const lp = this.filter(ch[i]);
      // linear interpolation between the previous and this (filtered) sample
      while (this.pos <= 1) {
        this.chunk[this.n++] = this.prev + (lp - this.prev) * this.pos;
        this.pos += this.ratio;
        if (this.n === 512) { this.port.postMessage(this.chunk, [this.chunk.buffer]); this.chunk = new Float32Array(512); this.n = 0; }
      }
      this.pos -= 1;
      this.prev = lp;
    }
    return true;
  }
}
registerProcessor("llp-vad-resampler", VadResampler);
