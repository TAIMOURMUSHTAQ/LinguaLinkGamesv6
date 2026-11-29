// Vowel fingerprints: recognise a vowel from the shape of its sound, learnt from each child.
// Pure functions, no browser needed (unit tested). Nothing leaves the device.
//
// Why: picking the two lowest resonances (vowel.js formants) fails when they merge into one peak, as
// in a man's "aaa" or "ooo", or behind a cheap microphone: a measured "aaa" of 525/2800 Hz (really
// about 730/1090 Hz) was then taken for another vowel. A fingerprint does not pick peaks. It is the
// cepstrum of the spectrum's smooth envelope found by linear prediction (LPCC, a standard speech
// feature): 12 numbers that follow the shape of the mouth and throat (the vowel), not the voice's
// pitch, and not its loudness. The child's own A, E and O are learnt the first time each is held; a
// sound then counts as a vowel when it is close to that vowel's fingerprint and clearly further from
// the others.
//
// v6.4: the first fingerprint (energy in 24 hearing-scale bands) moved with the pitch: for a man's low
// voice the bands are as narrow as the spacing of the voice's harmonics, so a slightly higher "aaa"
// looked like his "ooo". In a lifelike test (tests/e2e/realvoice.mjs: natural voice, room echo, mains
// hum, fan noise, cheap microphone) it recognised a man's "aaa" 13% of the time; this one 100%.

export const N_CEP = 12;
const FMAX = 5000;      // the envelope is fitted from 0 to 5 kHz: every vowel resonance that matters
const ORDER = 12;       // prediction order: about 5 resonances in 5 kHz
const LIFTER = 22;      // weights the 12 numbers so that each counts about equally
const FLOOR = 1e-4;     // nothing below 40 dB under the loudest part counts (room-cleaned gaps)
const PRE = 0.97;       // pre-emphasis: a microphone or voice with more or less treble matters less
const LAG_HZ = 250;     // smooths the envelope over about 250 Hz, so a child's widely spaced
                        // harmonics (a high voice) are not taken for resonances

// The fingerprint of one frame of a (room-cleaned) power spectrum: 12 numbers, or null for silence.
export function fingerprint(power, binHz) {
  const K = Math.min(power.length, Math.floor(FMAX / binHz));
  if (K < 16) return null;
  const P = new Float64Array(K);
  let max = 0;
  for (let k = 1; k < K; k++) {
    P[k] = power[k] * (1 + PRE * PRE - 2 * PRE * Math.cos((Math.PI * k) / K));
    if (P[k] > max) max = P[k];
  }
  if (!(max > 1e-14)) return null;
  for (let k = 1; k < K; k++) if (P[k] < max * FLOOR) P[k] = max * FLOOR;
  P[0] = P[1];
  // the autocorrelation is the spectrum's cosine transform; the lag window smooths the envelope
  const r = new Float64Array(ORDER + 1);
  for (let m = 0; m <= ORDER; m++) {
    let s = 0;
    for (let k = 0; k < K; k++) s += P[k] * Math.cos((Math.PI * k * m) / K);
    r[m] = s * Math.exp(-0.5 * Math.pow((Math.PI * LAG_HZ * m) / FMAX, 2));
  }
  r[0] *= 1.0001;
  // Levinson-Durbin: A(z) = 1 + a1 z^-1 + ... + ap z^-p
  const a = new Float64Array(ORDER + 1);
  a[0] = 1;
  let err = r[0];
  for (let i = 1; i <= ORDER; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / err;
    const prev = a.slice();
    for (let j = 1; j < i; j++) a[j] = prev[j] + k * prev[i - j];
    a[i] = k;
    err *= 1 - k * k;
    if (!(err > 0)) return null;
  }
  // the prediction polynomial's cepstrum (the gain, which is the loudness, is left out)
  const c = new Float64Array(N_CEP + 1);
  const out = new Float64Array(N_CEP);
  for (let n = 1; n <= N_CEP; n++) {
    let s = n <= ORDER ? -a[n] : 0;
    for (let k = 1; k < n; k++) if (n - k <= ORDER) s -= (k / n) * c[k] * a[n - k];
    c[n] = s;
    out[n - 1] = s * (1 + (LIFTER / 2) * Math.sin((Math.PI * n) / LIFTER));
  }
  return out;
}

// A vowel's template from the frames heard while the child held it: the middle of each number, and
// how much it varies (kept between limits so one very steady or very wobbly hold cannot spoil it).
const SD_MIN = 0.22, SD_MAX = 0.9;
export function makeTemplate(frames, minFrames = 8) {
  const list = frames.filter(Boolean);
  if (list.length < minFrames) return null;
  const mu = new Array(N_CEP).fill(0), sd = new Array(N_CEP).fill(0);
  for (let j = 0; j < N_CEP; j++) {
    const v = list.map((f) => f[j]).sort((a, b) => a - b);
    mu[j] = v[v.length >> 1];                                            // median: robust to odd frames
    const q1 = v[Math.floor(v.length * 0.25)], q3 = v[Math.floor(v.length * 0.75)];
    sd[j] = Math.min(SD_MAX, Math.max(SD_MIN, (q3 - q1) / 1.35));
  }
  return { mu, sd, n: list.length };
}

// Distance of a frame (or the average of a few frames) to a template, in units of its spread.
export function templateDistance(print, tpl) {
  if (!print || !tpl) return Infinity;
  let s = 0;
  for (let j = 0; j < N_CEP; j++) { const z = (print[j] - tpl.mu[j]) / tpl.sd[j]; s += z * z; }
  return Math.sqrt(s / N_CEP);
}

// Two learnt templates are one sound said twice when they are this close (each in the other's units).
export const MIN_TEMPLATE_GAP = 1.2;
export function templateGap(a, b) {
  return (templateDistance(a.mu, b) + templateDistance(b.mu, a)) / 2;
}

// Does this sound count as the target vowel? templates: {vowel: template} learnt from the child.
// lenience 1 (first levels): further from the template is fine, a smaller gap to the others is enough;
// 0 (last levels): close, and clearly closer than to any other learnt vowel.
// Returns null when the target has no template yet (the caller then uses the resonance test).
export function matchTemplate(print, target, templates, lenience = 0.5) {
  const tpl = templates && templates[target];
  if (!tpl || !print) return null;
  const d = templateDistance(print, tpl);
  const reach = 1.6 + 2.2 * lenience;   // 3.8 on the first levels, about 2.1 on the last (U is close to O)
  if (d > reach) return false;
  const gap = 0.35 + 0.5 * (1 - lenience);
  for (const [v, other] of Object.entries(templates)) if (v !== target && other && templateDistance(print, other) - d < gap) return false;
  return true;
}

// The closest learnt vowel, if one is clearly closest (for "I hear ..." and Sky Glide).
export function nearestTemplate(print, templates, lenience = 0.5) {
  let best = null, bd = Infinity;
  for (const [v, t] of Object.entries(templates || {})) { const d = templateDistance(print, t); if (d < bd) { bd = d; best = v; } }
  return best && matchTemplate(print, best, templates, lenience) ? best : null;
}

// Average a few recent fingerprints (a steadier reading than one frame).
export function meanPrint(list) {
  const ok = list.filter(Boolean);
  if (!ok.length) return null;
  const out = new Float64Array(N_CEP);
  for (const p of ok) for (let j = 0; j < N_CEP; j++) out[j] += p[j] / ok.length;
  return out;
}

// Reference fingerprints: a typical A, E, I, O, U and hum for a man, a woman and a child, made from
// lifelike synthetic voices through room noise, echo and a cheap microphone (tests/e2e/out/gen-ref.mjs).
// They let the game tell, before it has learnt the child's own vowels, that a sound is clearly another
// vowel: an "ooo" said when E is asked is never counted or learnt as E. In tests on fresh voices the
// nearest reference was right for 94% of single frames.
export const REFERENCE_PRINTS = {
  man: { aah: [4.331, 2.825, -0.409, -2.531, -2.762, -1.715, -0.294, 0.016, -0.604, -0.791, -0.313, -0.361], ehh: [4.52, -0.449, -0.902, 2.211, 0.9, -1.285, -1.147, -1.433, -1.136, -0.452, 0.32, 0.097], eee: [3.282, -1.001, 3.26, 4.199, 0.494, -0.394, -1.393, -1.358, 0.429, -0.241, -0.502, -0.395], ooo: [3.907, 4.024, 2.088, -0.524, -2.024, -1.943, -0.928, -0.264, -0.19, -0.177, 0.217, -0.279], uuu: [3.74, 3.946, 2.412, 0.266, -1.08, -1.23, -0.477, 0.045, 0.012, -0.146, 0.045, -0.182], mmm: [3.233, 3.853, 3.116, 1.588, 0.295, -0.464, -0.535, -0.449, -0.346, -0.29, -0.163, -0.007] },
  woman: { aah: [3.999, 2.183, -1.639, -3.976, -3.302, -1.208, -0.011, -0.355, -0.696, -0.476, -0.28, 0.088], ehh: [3.725, -1.239, 0.881, 2.121, -1.631, -2.464, -2.202, -1.59, 0.261, 0.083, -0.243, -0.233], eee: [2.206, -1.414, 6.384, 2.176, -1.551, -0.975, -0.581, 0.195, -0.296, -0.637, 0.195, 0.284], ooo: [4.222, 3.485, 0.482, -2.384, -3.03, -1.66, -0.1, 0.126, -0.278, -0.378, -0.281, -0.584], uuu: [4.2, 3.715, 1.179, -1.373, -2.177, -1.1, 0.258, 0.372, -0.101, -0.241, -0.182, -0.537], mmm: [3.544, 3.647, 2.142, 0.41, -0.21, 0.079, 0.446, 0.188, -0.285, -0.435, -0.175, -0.322] },
  child: { aah: [3.996, 0.828, -3.346, -4.714, -2.511, 0.173, 0.153, -0.715, -0.33, -0.199, 0.327, 0.62], ehh: [3.228, -2.247, 2.315, 0.381, -1.62, -1.708, -2.27, -0.266, 0.395, -0.554, -0.254, -0.035], eee: [0.899, 0.47, 6.905, -1.347, -0.747, -0.331, 0.077, -0.382, -0.96, 0.45, -0.133, -0.24], ooo: [4.102, 3.187, 0.089, -2.48, -2.57, -1.129, -0.15, -0.309, -0.578, -0.543, -0.434, -0.318], uuu: [4.678, 2.893, -0.858, -2.963, -1.59, 0.7, 0.936, -0.038, -0.317, -0.355, -0.572, 0.053], mmm: [3.172, 3.609, 2.709, 1.256, 0.235, -0.253, -0.404, -0.598, -0.653, -0.476, -0.14, -0.169] },
};
const REF_VOWELS = ["aah", "ehh", "eee", "ooo", "uuu", "mmm"];
const rms = (a, b) => { let s = 0; for (let j = 0; j < N_CEP; j++) s += (a[j] - b[j]) ** 2; return Math.sqrt(s / N_CEP); };

// Distance from a fingerprint to each vowel's closest reference (any voice type).
export function referenceDistances(print) {
  const d = {};
  for (const v of REF_VOWELS) d[v] = Math.min(...Object.values(REFERENCE_PRINTS).map((t) => rms(print, t[v])));
  return d;
}

// Is this clearly another vowel than the target? The nearest reference is another vowel, at under
// `ratio` of the target's distance. O and U are not held against each other (they are close).
export const REF_RATIO = 0.7;
export function clearlyOtherByReference(print, target, ratio = REF_RATIO) {
  if (!print) return null;
  const d = referenceDistances(print);
  let best = null; for (const v of REF_VOWELS) if (!best || d[v] < d[best]) best = v;
  const near = { ooo: "uuu", uuu: "ooo" }[target];
  return best !== target && best !== near && d[best] < ratio * d[target] ? best : null;
}
