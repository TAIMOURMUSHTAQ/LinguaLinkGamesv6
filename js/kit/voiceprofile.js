// Level 0 voice profiles: what the voice games learn about one child's voice, kept on this device.
//
// Level 0 ("My Voice", js/games/voice.js) asks the child for each sound once: A, E, I, O and U held,
// a hum (M), a hiss (S), a low and a high note, and one long "aaa". It keeps only numbers measured
// from those sounds (no audio, ever):
//   templates  the child's own fingerprint of each vowel (vowelprint.js makeTemplate: 12 numbers + spread)
//   anchors    the child's two main resonances per vowel (vowel.js makeVowelAnchors)
//   humLimit   where this child's hum ends and their vowels begin
//   pitch      their low, middle and high note (Hz)
//   holdSec    their longest steady "aaa" (seconds)
// Balloon Breeze and Sky Glide use the templates from the first round, so every sound is judged
// against this child's own version of it; Voice Painter starts on their own middle note and range.
//
// Whose profile: inside LinguaLink360 the page gives a patient reference, which is only ever kept here
// as a short one-way code. Played on its own, the device asks "Who is playing?" and keeps a nickname
// and an animal (never a real name). Without either, the device has one shared profile.
import { load, save } from "./storage.js";

export const VOICE_GAMES = ["breeze", "glide", "pitch", "shapes", "garden"];
export const REFRESH_DAYS = 28;          // suggest Level 0 again after 4 weeks
export const MISSES_FOR_REFRESH = 5;     // or after this many skipped or stuck rounds in a row
export const AVATARS = ["🦊", "🐼", "🐯", "🐸", "🐙", "🦄", "🐧", "🐢", "🦁", "🐨", "🐰", "🐳"];
const DAY = 24 * 60 * 60 * 1000;

// FNV-1a: a short one-way code for the patient reference (so it is not written to storage as is).
export function shortCode(s) {
  let h = 0x811c9dc5;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

let embeddedId = null;
// Called once at start: a LinguaLink360 patient reference picks the profile automatically.
export function usePatient(patientRef) { embeddedId = patientRef ? "ref-" + shortCode(patientRef) : null; }
export const isAutomatic = () => !!embeddedId;

// ---------- players (standalone) ----------
function who() { const w = load("who", null); return w && Array.isArray(w.list) ? w : { active: null, list: [] }; }
export function players() { return who().list; }
export function activePlayer() { const w = who(); return w.list.find((p) => p.id === w.active) || null; }
export function cleanNick(s) { return String(s || "").replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().slice(0, 14); }
export function addPlayer({ nick, avatar }) {
  const w = who();
  const p = { id: "p" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), nick: cleanNick(nick) || avatar || "🙂", avatar: AVATARS.includes(avatar) ? avatar : AVATARS[0] };
  w.list.push(p); w.active = p.id; save("who", w);
  return p;
}
// id null: nobody chosen, the device's shared profile is used
export function choosePlayer(id) { const w = who(); if (!id || w.list.some((p) => p.id === id)) { w.active = id || null; save("who", w); } }
export function removePlayer(id) {
  const w = who();
  w.list = w.list.filter((p) => p.id !== id);
  if (w.active === id) w.active = w.list[0] ? w.list[0].id : null;
  save("who", w);
  save("voice:" + id, null);
}

// The profile in use: the patient's, else the chosen player's, else the device's.
export function profileKey() {
  if (embeddedId) return embeddedId;
  const p = activePlayer();
  return p ? p.id : "device";
}

// ---------- the voice profile ----------
export function getVoice(key = profileKey()) {
  const v = load("voice:" + key, null);
  return v && v.v === 1 ? v : null;
}
export function saveVoice(profile, key = profileKey()) {
  return save("voice:" + key, { ...profile, v: 1, at: profile.at || Date.now() });
}
export function forgetVoice(key = profileKey()) { save("voice:" + key, null); }

// Level 0 done (or skipped by a grown-up): the levels after it are open.
export function warmupDone(key = profileKey()) { const v = getVoice(key); return !!(v && (v.done || v.skipped)); }

// Is it time to do Level 0 again? After 4 weeks, or when rounds keep getting stuck.
export function refreshDue(v = getVoice(), now = Date.now()) {
  if (!v || !v.done) return null;
  if (now - v.at > REFRESH_DAYS * DAY) return "age";
  if ((v.misses || 0) >= MISSES_FOR_REFRESH) return "misses";
  return null;
}
export const profileAgeDays = (v = getVoice(), now = Date.now()) => (v && v.at ? Math.floor((now - v.at) / DAY) : null);

// The games tell the profile how rounds go: a round finished resets the count, a round skipped or
// stuck (reminded several times) adds one. Only counted when a profile exists.
export function noteRound(ok, key = profileKey()) {
  const v = getVoice(key);
  if (!v || !v.done) return;
  const misses = ok ? 0 : (v.misses || 0) + 1;
  if (misses !== (v.misses || 0)) save("voice:" + key, { ...v, misses });
}

// A vowel the games learnt during play that Level 0 did not get (skipped, or too unclear then) is
// added to the profile, so it is known next time. Level 0's own vowels are never replaced here.
export function addTemplates(templates, key = profileKey()) {
  const v = getVoice(key);
  if (!v || !templates) return;
  const add = Object.fromEntries(Object.entries(templates).filter(([k, t]) => t && !(v.templates && v.templates[k])));
  if (Object.keys(add).length) save("voice:" + key, { ...v, templates: { ...(v.templates || {}), ...add } });
}

// Voice Painter: the middle note and how many semitones from the middle the pictures may use.
// The level's range is never made bigger, only smaller when the child's own range is small.
export function pitchPlan(levelRange, v = getVoice()) {
  const p = v && v.pitch;
  if (!p || !p.mid) return null;
  const span = p.lo && p.hi && p.hi > p.lo ? 12 * Math.log2(p.hi / p.lo) : null;   // semitones
  const range = span ? Math.min(levelRange, Math.max(2.5, (span / 2) * 0.9)) : levelRange;
  return { center: p.mid, range };
}
