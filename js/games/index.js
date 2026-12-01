// Game registry. To add a game: create js/games/<id>.js exporting the same shape, then list it here.
import breeze from "./breeze.js";
import glide from "./glide.js";
import mouth from "./mouth.js";
import firefly from "./firefly.js";
import garden from "./garden.js";
import letters from "./letters.js";
import numbers from "./numbers.js";
import balance from "./balance.js";
import body from "./body.js";
import pitch from "./pitch.js";
import shapes from "./shapes.js";
import sustain from "./sustain.js";
import voice from "./voice.js";

export const GAMES = [breeze, glide, pitch, shapes, sustain, mouth, firefly, garden, letters, numbers, balance, body];
// Level 0 (My Voice) is started from the map of each voice game, not from its own tile.
export const VOICE_START = voice;
export const byId = Object.fromEntries([...GAMES, voice].map((g) => [g.id, g]));
