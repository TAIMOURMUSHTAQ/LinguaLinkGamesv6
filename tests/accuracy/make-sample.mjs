// Makes recorder-format ZIPs (like lab/record.html exports) from GENERATED voices of a man, a woman
// and a child, to test the accuracy checker itself. These are not real voices: the real accuracy can
// only come from real recordings.
// Usage: node tests/accuracy/make-sample.mjs [out folder]  ->  voices_SYN-M_..., SYN-W, SYN-C
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync, crc32 } from "node:zlib";

const OUT = process.argv[2] || fileURLToPath(new URL("./out/samples/", import.meta.url));
mkdirSync(OUT, { recursive: true });
const SR = 48000;
let seed = 21;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
function filt(x, fs, bws) {
  fs.forEach((F, j) => {
    const bw = bws[j], r = Math.exp((-Math.PI * bw) / SR), c = 2 * r * Math.cos((2 * Math.PI * F) / SR), d = -r * r, g = 1 - c - d;
    let y1 = 0, y2 = 0; const y = new Float64Array(x.length);
    for (let i = 0; i < x.length; i++) { y[i] = g * x[i] + c * y1 + d * y2; y2 = y1; y1 = y[i]; }
    x = y;
  });
  return x;
}
const norm = (x, amp) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); return x.map((v) => (v / (m || 1)) * amp); };
const noise = (sec, amp = 1) => Float64Array.from({ length: Math.floor(sec * SR) }, () => rnd() * amp);
function pulses(f0, sec, jitter = 0.015) { const n = Math.floor(sec * SR), x = new Float64Array(n); let ph = 0; for (let i = 0; i < n; i++) { ph += (f0 * (1 + jitter * Math.sin(i / 2400))) / SR; if (ph >= 1) { ph -= 1; x[i] = 1; } } return x; }
// the sound starts after a short pause and fades in and out, as a person's would
const shape = (x, lead = 0.4) => { const z = new Float64Array(Math.floor(lead * SR) + x.length); z.set(x, Math.floor(lead * SR)); const f = Math.floor(0.08 * SR); for (let i = 0; i < f; i++) { const k = i / f; z[Math.floor(lead * SR) + i] *= k; z[z.length - 1 - i] *= k; } return z; };
const room = (sec) => noise(sec, 0.0008);
const mix = (a, b) => a.map((v, i) => v + (b[i] || 0));
const cat = (...p) => { const x = new Float64Array(p.reduce((a, q) => a + q.length, 0)); let o = 0; for (const q of p) { x.set(q, o); o += q.length; } return x; };

const PEOPLE = {
  "SYN-M": { sex: "male", age: "18+", f0: 120, F: { aah: [730, 1090, 2440, 3400], ehh: [530, 1850, 2480, 3500], eee: [270, 2290, 3010, 3600], ooo: [500, 850, 2400, 3300], uuu: [300, 870, 2240, 3300], mmm: [250, 1100, 2300, 3300] } },
  "SYN-W": { sex: "female", age: "18+", f0: 210, F: { aah: [850, 1220, 2810, 3800], ehh: [620, 2200, 2900, 3900], eee: [310, 2790, 3310, 4100], ooo: [540, 950, 2700, 3700], uuu: [370, 950, 2700, 3700], mmm: [270, 1200, 2600, 3600] } },
  "SYN-C": { sex: null, age: "7-12", f0: 290, F: { aah: [1030, 1370, 3170, 4300], ehh: [690, 2400, 3300, 4300], eee: [370, 3200, 3730, 4600], ooo: [620, 1100, 3180, 4300], uuu: [430, 1170, 3260, 4300], mmm: [290, 1250, 2500, 3500] } },
};
function make(p, id, sec) {
  const v = (s, d = sec - 0.6, amp = 0.25) => norm(filt(pulses(p.f0, d), p.F[s], [80, 100, 140, 200]), amp);
  switch (id) {
    case "room": return room(sec);
    case "mmm": { let x = filt(pulses(p.f0, sec - 0.6), p.F.mmm, [60, 300, 400, 500]); for (let k = 0; k < 3; k++) { let q = 0; x = x.map((y) => (q = q + 0.08 * (y - q))); } return mix(shape(norm(x, 0.25)), room(sec)); }
    case "sss": return mix(shape(norm(filt(filt(noise(sec - 0.6), [5200, 7600], [1800, 2000]), [6400], [3000]), 0.12)), room(sec));
    case "haa": return mix(cat(room(0.4), norm(filt(noise(0.3), p.F.aah, [300, 300, 400, 500]), 0.08), v("aah", sec - 1)), room(sec));
    case "maa": { let m = filt(pulses(p.f0, 0.35), p.F.mmm, [60, 300, 400, 500]); for (let k = 0; k < 3; k++) { let q = 0; m = m.map((y) => (q = q + 0.08 * (y - q))); } return mix(cat(room(0.4), norm(m, 0.2), v("aah", sec - 1)), room(sec)); }
    case "shh": return mix(shape(norm(filt(filt(noise(sec - 0.6), [2500, 4200], [1800, 2000]), [3350], [3000]), 0.1)), room(sec));
    case "fff": return mix(shape(norm(filt(noise(sec - 0.6), [3000], [6000]), 0.04)), room(sec));
    case "whisper": return mix(shape(norm(filt(noise(sec - 0.6), p.F.aah, [200, 250, 300, 400]), 0.03)), room(sec));
    case "talk": { const seq = ["ooo", "aah", "eee", "ehh", "uuu", "aah", "ooo", "eee", "aah", "ehh"]; return mix(cat(...seq.flatMap((s) => [v(s, 0.35, 0.22), room(0.25)])), room(sec)); }
    default: return mix(shape(v(id)), room(sec));
  }
}
const PLAN = [["room", "room", 1, 6], ["aah", "sound", 2, 8], ["ehh", "sound", 2, 8], ["eee", "sound", 2, 8], ["ooo", "sound", 2, 8], ["uuu", "sound", 2, 8], ["mmm", "sound", 2, 8], ["sss", "sound", 2, 8], ["haa", "sound", 2, 8],
  ["maa", "decoy", 1, 6], ["shh", "decoy", 1, 6], ["fff", "decoy", 1, 6], ["whisper", "decoy", 1, 6], ["talk", "decoy", 1, 8]];

function wav(x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2);
  return b;
}
function zip(files) {   // deflated entries, as an archive tool would make (the checker reads both kinds)
  const local = [], central = []; let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name), body = deflateRawSync(f.data), crc = crc32(f.data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(name.length, 26);
    local.push(h, name, body);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(f.data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    central.push(c, name); off += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cd, e]);
}
const today = new Date().toISOString().slice(0, 10);
for (const [code, p] of Object.entries(PEOPLE)) {
  const files = [], clips = [];
  for (const [id, kind, takes, sec] of PLAN) for (let t = 1; t <= takes; t++) {
    const file = `${code}_${id}_t${t}.wav`;
    files.push({ name: file, data: wav(make(p, id, sec)) });
    clips.push({ file, sound: id, kind, take: t, seconds: sec, sample_rate: SR, code, age_group: p.age, sex: p.sex, first_language: "generated", device: "generated", microphone: "generated", room: "quiet" });
  }
  files.push({ name: "manifest.json", data: Buffer.from(JSON.stringify({ tool: "LinguaLink Play voice recorder", version: 2, consent_version: "generated", recorded_on: today, processing: "generated voices for testing the checker", clips }, null, 2)) });
  const out = join(OUT, `voices_${code}_${today}.zip`);
  writeFileSync(out, zip(files));
  console.log(out);
}
