// Helpers for the accuracy checker: reading the recorder's ZIPs and WAVs, and the report.
import { inflateRawSync } from "node:zlib";

// ---------- ZIP (stored or deflated entries) ----------
export function readZip(buf) {
  const files = {};
  // the end of the central directory
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a ZIP file");
  const count = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad ZIP directory");
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8").split("/").pop();
    const lNameLen = buf.readUInt16LE(local + 26), lExtraLen = buf.readUInt16LE(local + 28);
    const data = buf.subarray(local + 30 + lNameLen + lExtraLen, local + 30 + lNameLen + lExtraLen + size);
    if (name) files[name] = method === 0 ? Buffer.from(data) : method === 8 ? inflateRawSync(data) : null;
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

// ---------- WAV (16-bit or 32-bit float, any channels: the first is used) ----------
export function parseWav(buf) {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") throw new Error("not a WAV file");
  let p = 12, fmt = null;
  while (p + 8 <= buf.length) {
    const id = buf.toString("ascii", p, p + 4), size = buf.readUInt32LE(p + 4), body = p + 8;
    if (id === "fmt ") fmt = { format: buf.readUInt16LE(body), channels: buf.readUInt16LE(body + 2), rate: buf.readUInt32LE(body + 4), bits: buf.readUInt16LE(body + 14) };
    if (id === "data" && fmt) {
      const step = (fmt.bits / 8) * fmt.channels, n = Math.floor(Math.min(size, buf.length - body) / step), out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const o = body + i * step;
        out[i] = fmt.format === 3 ? buf.readFloatLE(o) : fmt.bits === 16 ? buf.readInt16LE(o) / 32768 : fmt.bits === 24 ? (buf.readIntLE(o, 3) / 8388608) : buf.readInt32LE(o) / 2147483648;
      }
      out.rate = fmt.rate;
      return out;
    }
    p = body + size + (size & 1);
  }
  throw new Error("WAV without audio data");
}
export function resample(pcm, rate) {
  if (!pcm.rate || pcm.rate === rate) return pcm;
  const k = pcm.rate / rate, n = Math.floor(pcm.length / k), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i * k, j = Math.floor(x), f = x - j; out[i] = (pcm[j] || 0) * (1 - f) + (pcm[j + 1] || 0) * f; }
  return out;
}

// ---------- the report ----------
export const MODULES = ["a", "e", "o", "u", "m", "s", "h"];
export const TARGET = { a: "aah", e: "eee", o: "ooo", u: "uuu", m: "mmm", s: "sss", h: "haa" };
export const LETTER = { a: "A aaa", e: "E eee", o: "O ooo", u: "U uuu", m: "M mmm", s: "S sss", h: "H haaa" };
// sounds that may fairly count for a module and are not held against it: "haaa" and "maaa" end in a
// real "aaa", so they are fine in the A module. Talking is only checked for whole holds (a word can
// contain a vowel for a moment; it must never hold 2.5 s).
const NOT_AGAINST = { a: ["haa", "maa"], h: [] };
// The pass marks: a module passes when all five hold.
export const PASS = { recognised: 90, completes: 90, breaks: 0.2, falseAccept: 5, falseHolds: 0 };

export function groupOf(m = {}) {
  if (m.age_group === "3-6" || m.age_group === "7-12") return "child";
  if (m.age_group === "13-17") return "teen";
  if (m.sex === "female") return "woman";
  if (m.sex === "male") return "man";
  return "adult";
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pct = (x) => (x == null ? "–" : `${Math.round(x)}%`);

// One module in one phase, over a set of speakers' segments.
function measure(rows, mod) {
  const target = rows.filter((s) => s.sound === TARGET[mod] && s.kind === "sound");
  const against = rows.filter((s) => s.sound !== TARGET[mod] && !(NOT_AGAINST[mod] || []).includes(s.sound));
  // H starts with the breath, which is not the held sound: it is measured from the start of the hold
  const rec = target.map((s) => { const n = mod === "h" && s.mods[mod].held ? s.mods[mod].held : s.mods[mod]; const sounding = n.right + n.wrong + n.unsure; return sounding ? (n.right / sounding) * 100 : 0; });
  const fa = against.filter((s) => s.sound !== "talk").map((s) => { const n = s.mods[mod]; const all = n.right + n.wrong + n.unsure + n.silent; return all ? (n.right / all) * 100 : 0; });
  const worst = {};
  for (const s of against) { if (s.sound === "talk") continue; const n = s.mods[mod], all = n.right + n.wrong + n.unsure + n.silent; const v = all ? (n.right / all) * 100 : 0; worst[s.sound] = Math.max(worst[s.sound] || 0, v); }
  const worstSound = Object.entries(worst).sort((a, b) => b[1] - a[1])[0];
  return {
    clips: target.length,
    recognised: mean(rec),
    completes: target.length ? (target.filter((s) => s.mods[mod].completed).length / target.length) * 100 : null,
    breaks: mean(target.map((s) => s.mods[mod].breaks)),
    longest: mean(target.map((s) => s.mods[mod].longest)),
    falseAccept: mean(fa),
    falseHolds: against.filter((s) => s.mods[mod].progress >= 2.5).map((s) => s.sound),
    worst: worstSound && worstSound[1] > 0 ? `${worstSound[0]} ${Math.round(worstSound[1])}%` : "–",
  };
}
function verdict(r) {
  if (!r.clips) return "no recordings";
  const fails = [];
  if (r.recognised < PASS.recognised) fails.push("recognition");
  if (r.completes < PASS.completes) fails.push("holds");
  if (r.breaks > PASS.breaks) fails.push("false breaks");
  if (r.falseAccept > PASS.falseAccept) fails.push("false acceptance");
  if (r.falseHolds.length > PASS.falseHolds) fails.push("wrong sound held");
  return fails.length ? "FAIL: " + fails.join(", ") : "PASS";
}

export function analyse(results) {
  const ok = results.filter((r) => r.segs);
  const rowsOf = (phase, group = null) => ok.filter((r) => !group || groupOf(r.meta) === group).flatMap((r) => r.segs.filter((s) => s.phase === phase && s.mods));
  const data = { speakers: ok.map((r) => ({ code: r.code, group: groupOf(r.meta), device: r.meta.device, microphone: r.meta.microphone, room: r.meta.room, learnt: r.segs.filter((s) => s.phase === "learn").map((s) => ({ sound: s.sound, ...(s.learnt || { learnt: false, print: false }) })) })), failed: results.filter((r) => r.error).map((r) => ({ code: r.code, error: r.error })), modules: {}, groups: {} };
  for (const phase of ["fresh", "learned"]) for (const m of MODULES) { const r = measure(rowsOf(phase), m); r.verdict = verdict(r); (data.modules[m] ||= {})[phase] = r; }
  const groups = [...new Set(ok.map((r) => groupOf(r.meta)))];
  for (const g of groups) for (const m of MODULES) { const r = measure(rowsOf("learned", g), m); r.verdict = verdict(r); (data.groups[g] ||= {})[m] = r; }

  const head = "| Module | Phase | Recognised | Completes 5 s | Breaks per hold | False acceptance | Worst look-alike | Wrong sound held | Verdict |\n|---|---|---|---|---|---|---|---|---|";
  const row = (m, phase, r) => `| ${LETTER[m]} | ${phase} | ${pct(r.recognised)} | ${pct(r.completes)} | ${r.breaks == null ? "–" : r.breaks.toFixed(2)} | ${pct(r.falseAccept)} | ${r.worst} | ${r.falseHolds.length ? r.falseHolds.join(", ") : "none"} | ${r.verdict} |`;
  const lines = [];
  lines.push(`# Voice recognition accuracy`, "", `${ok.length} speaker(s) checked${data.failed.length ? `, ${data.failed.length} could not be checked` : ""}: ` +
    Object.entries(ok.reduce((a, r) => { const g = groupOf(r.meta); a[g] = (a[g] || 0) + 1; return a; }, {})).map(([g, n]) => `${n} ${g}`).join(", ") + ".", "",
    `Pass marks: at least ${PASS.recognised}% of a held target sound recognised, at least ${PASS.completes}% of steady holds complete a 5 s practice, at most ${PASS.breaks} false breaks per hold, at most ${PASS.falseAccept}% false acceptance of other sounds, and no other sound held up to the checkpoint.`, "",
    "**Fresh** is a first practice (the game does not know the voice yet). **Learned** is after the game learnt the speaker's own A, E, O and U, as it does in play.", "",
    "## By module", "", head);
  for (const m of MODULES) for (const phase of ["fresh", "learned"]) lines.push(row(m, phase, data.modules[m][phase]));
  lines.push("", "## By speaker group (learned)", "", "| Group | " + MODULES.map((m) => LETTER[m]).join(" | ") + " |", "|---|" + MODULES.map(() => "---").join("|") + "|");
  for (const g of groups) lines.push(`| ${g} | ` + MODULES.map((m) => { const r = data.groups[g][m]; return r.clips ? `${pct(r.recognised)} / FA ${pct(r.falseAccept)}${r.verdict === "PASS" ? "" : " ✗"}` : "–"; }).join(" | ") + " |");
  lines.push("", "Each cell: recognised / false acceptance (✗ = below a pass mark).", "", "## Speakers", "", "| Speaker | Group | Device | Microphone | Room | Own vowels learnt |", "|---|---|---|---|---|---|");
  for (const s of data.speakers) lines.push(`| ${s.code} | ${s.group} | ${s.device || "–"} | ${s.microphone || "–"} | ${s.room || "–"} | ${s.learnt.map((l) => `${l.sound} ${l.print ? "✓" : "✗"}`).join(" ") || "–"} |`);
  if (data.failed.length) lines.push("", "Not checked: " + data.failed.map((f) => `${f.code} (${f.error})`).join("; "));
  const markdown = lines.join("\n") + "\n";
  const text = MODULES.map((m) => { const f = data.modules[m].fresh, l = data.modules[m].learned; return `${LETTER[m].padEnd(8)} fresh ${pct(f.recognised).padStart(4)} rec, ${pct(f.falseAccept).padStart(4)} FA | learned ${pct(l.recognised).padStart(4)} rec, ${pct(l.completes).padStart(4)} complete, ${l.breaks == null ? "–" : l.breaks.toFixed(2)} breaks, ${pct(l.falseAccept).padStart(4)} FA (worst ${l.worst})  ${l.verdict}`; }).join("\n");
  return { data, markdown, text };
}
