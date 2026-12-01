# Changelog

## 6.9.0 (2026-12-01)

### New game: Hold the Sound (`sustain`)
Hold one sound for longer and longer, set up and followed by the therapist.
- **Seven modules:** A "aaa", E "eee", O "ooo", U "uuu", M "mmm" (lips closed), S "sss" and H "haaa"
  (a breath, then "aaa"). Each has its own friend: a balloon, kite, bubble, moon, bee, snake or the wind.
- **Four levels:** hold for 5, 10, 15 and 20 seconds, with a flag at half.
  - Before the flag, a break sends the hold back to the start.
  - After the flag, a break sends it back to the flag only, and the second half must be held in one go.
- **A break** is the sound stopping for more than 0.3 s, or another sound. M counts "maaa" as a break,
  S counts a voice as a break, and H needs the breath again after every break.
- **The next level** opens after 3 successful practices of the current one. Stop ends a practice as failed,
  and failed practices are counted separately.
- **The patient sees pictures and practice dots only:** no numbers, no clock, no report. The result is not
  kept in the device's history and does not appear in the Grown-ups area.
- **The therapist gets one result per practice:**
  - longest hold;
  - voice breaks, split before and after the checkpoint;
  - successful and failed practices;
  - average hold, time to the checkpoint and right-sound share;
  - days since the last practice.
- **LinguaLink360:** the module is set per assignment (`module`, `level`), and the server sends its counts
  (`done`, `fails`, `last`), so progress follows the patient. See `integration/HOLD-THE-SOUND.md`.
- `?debug=1` (testing only) shows the result that would be sent.
- New engine options: `privateResults`, a game's own level title (`levelTitle`), and
  `emitResult(..., { local: false })`.

### Hold the Sound: O, U and S tuned
Measured with recorded voices of a man, a woman and a child, through the real microphone code.
- **O and U are judged against each other.** At a woman's pitch (about 210 Hz) both read between the
  textbook O and U. Her O was recognised 15% of the time and her U 0%, although her two vowels are clearly
  apart. Now a sound counts as the target when it is clearly closer to it than to the partner (and not near
  A, E or I), and as a break when it is clearly closer to the partner. Her O and U are now recognised, and a
  U in the O module (or an O in the U module) is a break for every voice.
- **Learning the patient's own O or U** uses only sounds that are clearly the target, so a U said in the O
  module on the first practice is never learnt as the patient's O.
- **S:** the hiss must be centred high, as an "sss" is (measured 5.7 kHz for an adult, 7.3 kHz for a child).
  A noise centred low ("shh" about 2.8 kHz, "fff", a breath or a whisper) is now a break instead of a pause.
- **H:** the breath must be one unbroken breath of at least 0.15 s. The first moment of any vowel, before
  its pitch is found, no longer counts as the "h".
- New microphone reading `hissShape` (`ratio`, `centre`) for this.

### Checking recognition with real voices
- **The voice recorder** (`lab/record.html`, internal) now collects:
  - every sound the games ask for (A, E as in egg, E as in see, O, U, M, S, H), each held 8 s, twice;
  - the room with nobody speaking;
  - decoys that must not count: "maaa", "shhh", "fff", a whispered "aaa", and normal talking;
  - a new "room" field (quiet, normal or noisy).
- **New accuracy checker** (`tests/accuracy/check.mjs`). It plays every speaker's recordings through Chrome's
  microphone into exactly the code the game uses, before and after the game learns the voice. It reports
  per module and per speaker group:
  - how much of each held sound is recognised;
  - whether a steady hold completes a 5 s practice;
  - false breaks;
  - how often other sounds wrongly count.

  It judges against pass marks and writes a report with numbers only, no audio. See
  `tests/accuracy/README.md` for the recording plan.
- `tests/accuracy/make-sample.mjs` makes generated-voice samples to try the checker. They are not real voices.

### Fixed with the accuracy checker
- **O and U with one of them learnt:** once a woman's own O was learnt, her U counted as O in the O module,
  and her U could never be learnt. Vowels not learnt yet carry a small penalty in the comparison, and the
  nearest learnt vowel to her U was her O. The O/U comparison now uses the textbook vowels only, and a learnt
  vowel decides alone only when both O and U are learnt.
- **Slow phones:** the engine gives a game at most 0.05 s per frame. At 10–20 frames a second, a 5 s hold
  needed 5–10 real seconds. Hold the Sound now counts real seconds.
- The vowel learning is shared by the game and the checker (`makeLearner` in `kit/sustain.js`).

### Guided by the therapist: no instructions or spoken prompts
- The level card of every game has no "How to play" steps or goal text, only the level, the controls and Start.
- No game speaks any more. This removes the "Say A, aaa" prompts in Balloon Breeze and Sky Glide, the
  end-of-game praise, and every spoken instruction. The "Spoken instructions" setting is removed.
- Kept: the short on-screen hints during play, and Word Garden's spoken practice word.


### Colour by Voice is voice only
- Touch and arrow-key controls are removed: only the voice colours the lines.
- In touch mode the level card says the game needs the voice and offers only Back to map.
- In automatic mode the card no longer says "Touch works too".
- If the microphone is blocked or missing, the game does not switch to touch. It shows "The
  microphone is needed" with Try again and Back to map.
- New engine flag `voiceOnly`, which any other game can use.

### Colour by Voice works the same for a man, a woman or a child
Reported: a woman's voice coloured the "high" lines easily and a man's the "low" lines.
- **Why:** "high" and "low" are measured from a middle note. That note was remembered for 30
  minutes (and kept in the device's Level 0 profile when no player was chosen), so the next person
  was judged against someone else's voice. If the voice check heard nothing, a guessed 250 Hz was
  used, which is far above a man's voice. And "high" began only about 1.4 semitones above the middle,
  within the natural rise and fall of speech.
- **A new voice is noticed:** when the middle note came from earlier, the first 2 seconds of voice
  are compared with what the lines ask. More than 6 semitones away (a man is about 12 below a woman)
  starts a new "aaah" check at once ("A new voice!"), and the picture goes on where it was.
- **"Check my voice again (a new player)"** on the level card of Colour by Voice and Voice Painter.
- **No guessed note:** if the check hears no voice, the first moment of colouring sets the middle note.
- **Up and down are moves:** a line going up asks for a rise of 2 semitones from the note of the line
  before when that note was low, or else from the middle note; a line going down the same way down.
  A high voice is always at least 0.75 semitones above the middle note (and a low one below it), so
  coming back to the middle note after a low line is not "high".
  The high or low voice must be held 0.3 seconds before the brush moves, so a moment's wobble does not
  colour.
- **Other voices and noise:** pitches more than an octave from the middle note are not used.
- The speech detector (Silero) is not used for these games: in our tests it does not count held
  vowels or hums as speech, and those are what the games ask for.
- New report fields: `middle_note_from`, `new_voice_checks`, `far_pitch_sec`, `final_rise_semitones`.

### Balloon Breeze: a held "ooo" no longer fills the E round
- **Why:** on level 1 a sound the game is unsure of fills the balloon slowly. A held "ooo" is clearly
  O on nearly every frame, but the odd frame in between was unsure and filled a little.
- **Fix:** a vowel clearly heard as another one stays "another vowel" for 0.6 s, and an unsure sound
  fills slowly only after it has lasted 0.3 s. A truly unclear sound still fills slowly on level 1.

## 6.8.0 (2026-11-29)

### Word Garden checks the sound in each word
Reported: with "Game listens" chosen, the game only showed the grown-up check and said "This browser
cannot check words".
- **Why it happened:** the word checker (Moonshine) was still loading. While it loads the grown-up
  checks, which is intended, but the screen gave the wrong reason and showed no progress.
- **The deeper problem:** a speech-to-text model writes the most likely real word, so it can "hear" cat
  when a child says "tat". It hides exactly the mistakes the game is for.

**The new sound check** (`js/kit/wordscore.js`) uses a letter model, wav2vec2-base-960h (Apache-2.0,
4-bit, 85 MB, on the device). For each try it scores how well the recording fits the target word and
how well it fits its near misses: the target sound swapped for the sounds children often use instead
(fronting, stopping, gliding, lisping), or left out. "cat" is scored against "tat", "gat", "dat" and
"at".
- **Right:** a flower blooms.
- **Clear near miss:** "Not quite. It sounded like 'tat'", then try again. A grown-up can tap **It was
  right** if the check got it wrong.
- **Unsure:** a grown-up decides that word with Clear or Try again. The check never guesses.
- **"th" sounds:** the letter model is least sure of these, so for them the check never says try again
  by itself.
- **Words without a marked sound** (custom lists) pass only when they fit very closely.
- **Results** record each near miss ("tat → cat"), and the report lists them.

**How the check was tested:**
- 41 words spoken by two text-to-speech voices, as recorded and made child-like, 168 cases in all
  (`tests/e2e/out/score-probe.mjs`). It decided 132 rightly and 7 wrongly, and left 29 to the
  grown-up.
- One mistake was accepted: "thun" for "sun", which the model itself heard as "son".
- It was then played through the game's real microphone path: "cat" blooms, and "tat" gets "it
  sounded like tat".
- The 8-bit version of the model was tried first and is not used: it missed most short words.

**Microphone and speed:**
- **The "t" at the start of a word was being lost.** The voice detector's resampler used a soft
  filter that smeared short consonants. It now uses a proper low-pass filter (63-tap windowed sinc),
  which also gives the voice detector cleaner sound.
- **The audio window was too late.** A try is taken from half a second before the voice began, never
  from the game's own voice. Cutting off the "t" had turned "tat" into "at", which can pass as "cat".
- **The check runs in a background thread,** so the game stays smooth while a word is checked. It
  falls back to the page if a browser cannot start the thread.
- **The first check is fast.** The model makes one silent warm-up run while it loads, because its
  first run is several times slower.

**Loading and fallbacks:**
- The model starts loading when Word Garden's map opens. While it loads, the screen says "Getting the
  word check ready… 40% · a grown-up checks until then".
- The service worker keeps the model, so only the first visit downloads it.
- If the check cannot run on a device, Word Garden tries Moonshine, then the browser's recogniser, then
  the grown-up. The reason is shown in the grown-ups' report.

**Labels:**
- An on-device check no longer says "online speech service", on screen or in the report.
- "No automatic word check here" replaces "the game moves on when the child speaks": it never does.

**Urdu:** Word Garden uses an Urdu sound check as soon as an Urdu letter model is added to
`models/wav2vec2-urdu-ONNX/`. The suggested model is `kingabzpro/wav2vec2-60-Urdu-V8` (Apache-2.0).
It has to be converted once on a computer that can run PyTorch; the steps are in `models/README.md`.
Until it has been tried with children, it only says right or leaves the word to the grown-up.

## 6.7.0 (2026-11-29)

### Animal Moves for tall players
Reported: a grown-up had to stand further and further back to fit in the picture. Far back, the
tracking lost them, and people or things behind them could get in the way.
- **No feet needed.** The poses never measured the feet. Levels 1 to 3 now ask only for the hands
  reaching up and the hips. Levels 4 and 5 (flamingo) ask down to the knees. The start-up check, the
  how-to and the on-screen message say exactly that. If one pose cannot see what it needs, the message
  is "Step back a little so I can see your hands / knees".
- **The camera zooms in on the player.** The body game asks for a 1280×720 camera picture. Once the
  player is found, it looks only at the part of the picture around them, leaving room above for arms
  reaching up and to the sides for arms out wide. It zooms in up to 2.5 times, so a player standing far
  back is still tracked well. The camera preview shows the zoom as a dashed box.
- **It follows one person.** Two people can be found. The game keeps the one it was already following,
  and at first chooses the biggest, most central one. So someone walking past behind the child is
  ignored, and the zoom crops out the background. After nearly a second with nobody seen, it looks at
  the whole picture again.
- **Focus and light.** Where the camera supports it, it is asked to keep focusing and adjusting to the
  light by itself.
- **Sizes.** Measurements are corrected for a wide (16:9) or upright camera picture, so every level
  needs the same movement as before. Buddy is drawn the same size in the middle of the screen however
  near or far the player stands.

### New game: Colour by Voice
A picture is coloured line by line with the voice. It is the eleventh game and a voice game, so Level 0
(My Voice) comes first and its notes are used. Otherwise the game runs a short voice check, shared with
Voice Painter. Like Voice Painter, the idea follows the target-line pitch displays used in voice work
(SpeechViewer, Visi-Pitch): the child's pitch is shown on a meter against the part the line needs.
- **Levels 1–3 (the way the line goes):**
  - **up:** a high voice, held high;
  - **across:** a steady voice, the same note;
  - **down:** a low voice, held low.

  The pictures are a road, a pole and a box; then a tent, a house and a boat; then a zigzag, a crown and
  mountains, which need quick changes.
- **Levels 4–5 (the height is the note):** the brush follows the line, so a sloping line is a slide of
  the voice and a line across is one exact note. The pictures are a diamond, a house and a boat; then a
  star, a castle and a fish.
- **When a picture is done:** it fills with colour.
- **No auto-advance:** a line waits for the voice. After 8 quiet seconds it is named again and made
  easier. Only a grown-up's Skip passes it.
- **Adaptive difficulty:** after slow lines, high and low need not go so far, a steady voice may wobble
  more, and slides are wider. After quick lines in a row, it gets a little harder.
- **Results:** lines coloured, the time on target, each kind of line, the voice range in Hz and
  semitones, and lines skipped. The report sentences are in English and Urdu.

### Fixed
- **Result screen crash (from 6.6.0).** When a level finished, the result screen stopped with a script
  error, in every game. The cause was that the "next" button's label was worked out before the Level 0
  target it depends on. It was found by the new browser test, which plays a whole level to its end.

## 6.6.0 (2026-11-28)

### No game moves on by itself
Reported: in Sky Glide the instruction sometimes came after the word had already passed, and if the
child said nothing the game carried on by itself. Every game was checked for the same problem.
- **Rule:** a round, ring, move, pose, picture, word or character never ends on a timer. The game waits,
  says the instruction again every few seconds, makes the task a little easier, and only a grown-up's
  **Skip** moves on (recorded as skipped).
- **Sky Glide:** each ring's sound is said when the ring appears, not when it arrives. In *Keep flying*
  the bird now hovers in front of a ring until the child makes its sound (or Skip); *Stop and say*
  never times out. Both ways to play are kept.
- **Sky Glide:** a sound must be heard for 0.12 s before it moves the bird, so a one-frame misreading
  never nudges it off its height.
- **Balloon Breeze** (no round time limit), **Fish Feast**, **Body Moves** and **Voice Painter** remind
  instead of failing; **Air Letters** and **Finger Count** no longer fail a character after 40 s: every
  20 s it is shown again with more room for error.

### Word Garden says right or try again (English)
Reported: Word Garden only listened and moved on, without saying whether the word was right.
- English words are now checked **on the device** by **Moonshine Tiny** (MIT, about 31 MB, served from
  our own server, no API key, audio never leaves the device), run by Transformers.js on ONNX Runtime
  Web. The word is taken from the voice detector's last seconds of audio (from just before listening
  began) and judged with the existing sound-alike rules: the flower blooms or the game says try again.
  An unclear try is listened to again once before it counts.
- If the checker finishes loading while a word is being said, that word is listened to again with the
  checker (before, it could wait on the grown-up check).
- Urdu words keep the grown-up check (Moonshine is English only). Without the model the existing checks
  are used. Voice-only mode no longer continues by itself: it waits for the grown-up.
- The server sends `.onnx` files uncompressed (the first load went from 156 s to 27 s locally).

### Level 0: My Voice
A short warm-up (about two minutes) before Level 1 of every voice game (Balloon Breeze, Sky Glide,
Voice Painter, Word Garden). The child makes each sound once while a face shows the mouth shape: A, E,
I, O and U held, a hum (M), a hiss (S), a low and a high voice, and one long "aaa".
- **Kept:** only numbers measured from the sounds, on the device: the child's own fingerprint of each
  vowel, their two main resonances per vowel, their hum limit, their low, middle and high note, and
  their longest steady "aaa". **No audio.** The fingerprints are never sent in results.
- **Used:** Balloon Breeze and Sky Glide judge each sound against this child's own version of it from
  the first round (no learning rounds); Voice Painter starts on the child's own middle note with a range
  that fits their voice (never bigger than the level's). Vowels learnt later in play are added to the
  profile; Level 0's own are never replaced.
- **Once for all:** done from any voice game, it completes Level 0 for all of them; Level 1 opens after
  it. A grown-up can skip one sound or all of Level 0. Nothing moves on by itself.
- **Whose voice:** inside LinguaLink360 the patient reference picks the profile automatically (stored
  only as a short one-way code). On its own, the device asks **Who is playing?**: a nickname and an
  animal, never a real name; or one shared profile for the device.
- **Refresh:** redo any time (map, or Grown-ups > Progress, which also shows the profile and can forget
  it). Suggested again after 4 weeks, or after 5 skipped rounds or rings in a row.
- Touch mode does not show Level 0. A LinguaLink360 page can turn it off with `voiceStart: false`.

### Phones and tablets
Every game was checked on a phone (portrait and landscape), a small phone and a tablet
(`tests/e2e/out/mobile-audit.mjs`, screenshots of every game, the level card and Level 0).
- **Phone held sideways:** the game's buttons sit in a column beside the picture and the top bar is
  slim, so a game with buttons has as big a picture as one without (before: 397 to 586 px wide on an
  844 px screen, depending on the game). The level card uses two columns there.
- The "turn your phone sideways" tip no longer covers the level card or results.

### Tests
- Unit 109/109 (new `tests/v66.test.mjs`: Level 0 profile, players, refresh, the games using the
  profile, a whole Level 0 run, waiting and Skip, trace games without a timer). Browser voice test
  33/33. Word Garden on-device check: "sun" blooms, "fun" is a try-again.

## 6.5.1 (2026-11-25)

### Balloon Breeze: a clearly wrong vowel never counts
Reported: holding “ooo” in the E round still filled the balloon. Two causes: level 1 fills slowly for
any voice (6.5), and the E round comes before O, so with O not yet learnt the game had nothing to
compare “ooo” with and could even learn it as the child’s E.
- **Reference fingerprints** (`vowelprint.js`): a typical A, E, I, O, U and hum for a man, a woman and a
  child, made from lifelike synthetic voices (`tests/e2e/out/gen-ref.mjs`). Before any vowel is learnt,
  a sound whose nearest reference is clearly another vowel (under 0.7 of the target’s distance; O and U
  not held against each other) is caught. In tests on fresh voices: “ooo” when E is asked blocked 100%,
  a real E never blocked; a real A blocked 1%, a real O 11% of single frames.
- A clearly different vowel now gives **no credit on any level** and is **never learnt**; the game says
  which vowel it heard. Only sounds the test is unsure of get the slower fill on levels 1 to 3.
- **Graded match** (`mic.similarity`): how close the sound is to the vowel asked for, 0 to 1 (the
  child’s own fingerprint once learnt, the references before). The balloon fills faster the closer the
  sound is. Each level sets how close it must be: 0.2, 0.3, 0.45, 0.6 and 0.7 from level 1 to 5, so
  the last levels accept a close match, not only an exact one. A clearly different vowel stays at 0.
- **Sky Glide:** a child’s “eee” with a weak upper resonance was taken for a hum “mmm” and flew the bird
  down; a sound whose fingerprint is clearly a vowel is no longer a hum.
- Tests: unit 96/96 (new: reference fingerprints); browser voice test adds the reported case.

### Level card fits every screen
- Reported on a laptop with a zoomed browser: the level number covered “Level 1 of 5” and Start was
  below the fold. A card taller than the screen now starts at the top (safe centring) instead of being
  cut off above; the badge has room; on wide but short screens the card is more compact and the ways
  to play sit in one row; Start stays pinned at the bottom while the card scrolls. Checked at 1490×800,
  1280×720, 1024×600 and a 390×844 phone.

## 6.5.0 (2026-11-25)

### Voice games answer the child again
Version 2 felt more responsive because it never judged the vowel: any held voice filled the balloon,
and Sky Glide steered by pitch. Since 6.2 a voice the strict vowel test was unsure of did nothing,
which children experienced as “it can’t hear me”.
- **Balloon Breeze:** on levels 1 to 3 any real voice now fills the balloon, more slowly when it is not
  the vowel asked for (60%, 50%, 40% speed), while the game says which sound it heard. Levels 4 and 5
  stay strict. A vowel’s first (learning) round counts the child’s voice in full, unless it clearly
  sounds like another vowel. `target_sound_pct` still reports how much of the voice was the right vowel.
- **Sky Glide:** on levels 1 to 3, when the strict test is unsure, the bird flies at half speed towards
  the learnt vowel the sound is closest to (the guess must hold for 0.3 s). Levels 4 and 5 stay strict.

### Voice detector (Silero VAD)
- `js/kit/vad.js` and `vad-worklet.js` run **Silero VAD v5** (MIT, 2.3 MB, `models/silero_vad_v5.onnx`)
  with **ONNX Runtime Web 1.22.0** (MIT, `vendor/onnxruntime/`), on the device, single-threaded, served
  from our server. The hub preloads it; `?tune=1` shows its decision and probability.
- It is a **second way in, never a veto**: tested on lifelike held sounds, it did not count steady
  “aaa” or hums “mmm” as speech (it is trained on conversation), though it caught “ehh” and “eee”
  (`tests/e2e/out/vad-probe`). So a voice counts if the old checks pass or the detector hears speech
  with some voicing; claps, hiss and noise still never count.

### Fish Feast
- **“Squeeze your eyes shut” removed** (23 moves now). “Nod yes” moves to level 1 so the first level
  of Big face moves still has five different moves.
- **Pip eats real sea food** instead of apples, strawberries, watermelon and pizza, drawn in code and
  moving as it would in the sea: a shrimp that darts and flicks its tail (level 1), a wriggling sea
  worm (2), a glowing swarm of plankton (3), a scuttling baby crab (4), and all of them plus drifting
  seaweed in the party level (5). The food drifts nearer while the child holds the move; then Pip
  snaps it up in a puff of crumbs and bubbles.

### Voice recorder for real data (internal)
- `lab/record.html`: consented, code-only (no names) recordings of A, E, I, O, U, M and S, two takes
  each, raw WAV, exported as one ZIP with a manifest; nothing uploaded. Served locally; on Render only
  with `LAB=1`. These recordings are the basis for measuring and training phoneme recognition.

### Tests
- Unit tests 95/95 (new: voice detector hysteresis, Breeze strict levels, Fish Feast sea food). Browser voice test now checks
  the slower fill and “heard A” on level 1, and strictness on level 4.

## 6.4.0 (2026-11-25)

### Vowel recognition (Balloon Breeze, Sky Glide)
- **New vowel fingerprint**: the cepstrum of the spectrum's envelope by linear prediction (LPCC), with
  a 250 Hz smoothing window and a 40 dB floor. The 6.3 fingerprint (24 hearing-scale bands) moved with
  the voice's pitch: for a man's low voice a slightly higher "aaa" looked like his "ooo", which is
  what failed on real devices.
- **New lifelike browser test** `tests/e2e/realvoice.mjs`: natural voice source (jitter, shimmer,
  vibrato, breath), room echo, 50 Hz mains hum, fan noise and a cheap microphone, through Chrome's
  fake microphone and the real Mic class. Each vowel is learnt from its first hold, then a second
  hold at another pitch and loudness is judged.

| Lifelike test, man's voice | 6.3 | 6.4 |
| --- | --- | --- |
| "aaa" recognised (first levels) | 13% | 100% |
| "aaa" taken for O | 47% | 0% |
| "eee", "mmm" taken for A, E or O | 88–100% | 0% |

- **Fixed (6.3 regression):** Sky Glide learnt a vowel from any held sound while its ring was next,
  so a child who kept saying "aaa" had it learnt as O. A sound whose resonances clearly say it is
  another vowel is now never learnt (Balloon Breeze too); only O and U are not held against each
  other, as an O read as U is the reading that misleads on real devices.
- Browser tests: `realvoice.mjs` 43/44, `voice.mjs` 29/30 (the one miss is the test's own timing: the
  room check finished after its sampling window). Unit tests 92/92.
- Known limit: for a high child's voice, U and O are acoustically almost the same, so "uuu" counts
  as O on the first levels; the child's O on the strictest level is recognised about half the time.

## 6.3.0 (2026-11-18)

### Vowel recognition (Balloon Breeze, Sky Glide)
- **Vowel fingerprints** (`js/kit/vowelprint.js`): each vowel is recognised from the whole shape of its
  sound (24 hearing-scale bands → 12 numbers, loudness ignored), learnt from the child's own A, E and O
  the first time each is held. Picking the two resonances failed when they merge (a man's "aaa" read
  as 525/2800 Hz) or behind a cheap microphone. In synthetic tests (man, man with close A/O, woman,
  child; clean and cheap microphone) A, E and O were recognised 100% at the easiest and the strictest
  setting and never confused; "eee" was never accepted. Known limit: "uuu" is close to O and is
  accepted as O on the first levels (rejected on most voices on the last levels).
- A fingerprint too like another vowel already learnt is refused (the child said the same sound
  twice), and learnt again on a later round. Vowels without a fingerprint still use the resonances.
- Sky Glide learns a vowel from any held voiced sound while its ring is next (not a hum, a hiss or
  another learnt vowel), instead of waiting until the resonance test already agreed.
- Microphone: the room level no longer creeps up into a held voice; a steady pitch counts as voice
  even just under the loudness bar. "eee" is never taken for a hum (a high second resonance), and a
  vowel is checked before the hum. A learnt resonance can only make a vowel closer, never further.
- `?tune=1` voice panel shows the distance to each learnt fingerprint.

### Fish Feast thresholds
- Smile, tongue (0.018) and puff thresholds lowered after on-device readings; a smile or a wide mouth
  no longer counts as a puff.

### Balloon Breeze
- No voice check screen at the start. Each round shows a big prompt and **says** its sound ("Say A,
  aaa"), also when spoken instructions are off. The game learns the child's own A, E and O the first
  time each is held, with a forgiving test meanwhile, so the balloon fills from the first try.
- Fewer things can block a real voice: a clear pitch is enough (the stricter "steady pitch" and the
  hum test no longer gate it; the strict vowel test still rejects other sounds).

### Fish Feast
- **Tongue check**: each tongue move (down, up, left, right) is learnt the first time it comes, like the
  puff; then 60% of the child's own move counts. A grown-up's Done during the check counts the move.

### Word Garden
- Words follow the **word list's own order**: the game's mix goes /p/, /b/, /t/, /d/ ... one word each;
  a chosen sound gives its words in list order. Each play continues where the last one stopped.
- Urdu letters are shown with their sound: م (ما), س (سا).
- `scripts/make-wordlist.py` regenerates `js/kit/wordlist.js` from LinguaLink360's seeders.

### Phones
- The screen no longer flickers: the game picture is only resized when its size really changes, and is
  drawn again at once.
- Games play upright too: "turn sideways" is a small hint that fades, not a full-screen block.
- Sharper picture on phones (2 pixels per point; slow devices still drop to 1).

### Checking on a real device
- `?tune=1` now also shows a live **voice panel** in every microphone game: room level, how loud the
  voice is above it, voice and pitch detected, the vowel heard and its distance to A, E, O, I and U.

## 6.2.0 (2026-11-17)

Vowels at phoneme level in Balloon Breeze, a sound mix in Sky Glide, new Fish Feast moves with a puff
check, and Word Garden built on the articulation word list. See `docs/detection-hurdles.md`.

### Balloon Breeze
- Only **A "aaa", E "ehh" and O "ooo"**. A strict test: the sound must be closest to the target among
  all five reference vowels, with a clear gap to the next one, so A, E and O are never taken for each
  other, and "eee", "uuu", a hum or a hiss never count. The sound must last a moment before the balloon
  fills. The voice check learns the child's own A, E and O.

### Sky Glide
- Steered by a **mix of sounds**: from the bottom, a hum "mmm", O, A, E and a hiss "sss". The voice
  check also learns the child's hum.

### Fish Feast
- Removed: surprised, sad and cross faces. Added: **tongue up**; "tongue out" is now **tongue down**.
- **Puff check**: before the first puff the child puffs for 3 seconds and the game learns that face's
  puff from five signals (the face model's score, three cheek widths, the cheeks coming forward).
- `?tune=1` shows the live face numbers on screen, for tuning on a real device.

### Word Garden
- Words come **only from the articulation word list** (the same list as LinguaLink360's Articulation
  page): 24 English sounds and 38 Urdu letters, each at the start, middle and end of words.
- On the level card: **language** (English by default, or Urdu with only Urdu words) and **sound**
  ("Game's mix" or any one sound of the list). Levels: start, middle, end, all three, then a big mix.
  Each play moves on through the list, so the words change.
- Pictures where one fits the word; every other word (and every Urdu word) is **animated word art**.
- **Detection fixes**: early results count, a slow online result is no longer thrown away, a
  microphone that delivers silence to the recogniser is switched, Urdu words are compared correctly, a
  spelling near miss counts only if the practised sound is still there, and a new *Word check accent*
  setting (US, UK, South Asia).
- Removed: the "Correct" button in *Game listens*, and the phrases and sentences (they were not in the
  word list).

### Fixed in the final check
- A sound or language chosen on Word Garden's card was forgotten after reloading the page.
- The microphone switch could trigger wrongly after a word (it read a fresh, silent listen).
- Sky Glide asked for the hum again on every level when the hum check learnt nothing.
- Fish Feast: a puff check that learnt nothing made puffs impossible for the visit; Skip now skips the check.
- Word art was washed out (most of all in Urdu); the card's sound picker is labelled "Sound".
- The session report names Fish Feast's tongue-out move "Tongue down", as the game does.

## 6.0.1 (2026-11-11)

Fixes from the first test on the live site.

### Fixed
- **E and I were the same sound.** The games asked for E as "eee" and I as "iii", and held out those are one
  sound, so saying "iiii" was heard as E. The five vowels are now A "aaa" (father), E "ehh" (egg), I "eee" (see),
  O "ooo" (go), U "uuu" (moon), which are clearly different. Sky Glide heights from the bottom: U, O, A, E, I.
- **Voice Painter jumped around.** A pitch reading that slips (an octave or far off) no longer moves the brush;
  a real jump of the voice is followed once a few readings agree. The voice check uses steady readings only.
- **The level card needed scrolling** to reach Start. It now has two columns on wider screens, and on phones the
  Start button stays in view. The note about Word Garden recordings shows only on Word Garden.
- Voice Painter's picture at the end of a drawing sits on a white circle.
- **Word Garden, "Game listens":** the Correct button is gone, so a word only counts when the game hears it. A
  grown-up who wants to judge the words chooses "Grown-up checks" on the level card.
- **Camera games start much sooner:** the server sends the camera engine and models compressed (the engine
  goes from 11 MB to under 3 MB), and the engine is fetched in the background a few seconds after the home
  screen opens (not in touch mode or with data saver on).
- **Balance Tray:** a fruit that falls off is replaced at once (0.3 s), also while the game waits for hands.
  One hand can hold the tray on its own: the tray follows the tilt of that hand. "Show your hands" only shows
  when no hand is in view.
- **Finger Numbers and Air Letters track faster:** each game looks for only as many hands as it needs (the
  hand model searches the whole picture on every frame until it has found that many). In Finger Numbers the
  whole hand draws at once when the level's finger is not up, without a jump when the finger flickers.

## 6.0.0 (2026-11-11)

Ten games, all five vowels, more face and tongue moves, and a new game for the pitch of the voice.

### New
- **Voice Painter** (`js/games/pitch.js`): paint a picture (a slide, a rainbow, waves, a roof, a castle, a roller
  coaster) with the pitch of the voice. A higher voice paints higher, a lower voice lower, and the same note paints
  a straight line. A short "aaah" sets the middle note for each child. Two ways to play: *Brush waits* (moves only
  while the child makes a sound) and *Brush keeps going*.
- **Fish Feast has 24 moves**, in three ways to play: *Mixed moves*, *Mouth and tongue* (lips, cheeks, tongue out,
  tongue left and right, tongue out and in, tongue side to side) and *Big face moves* (open very wide, chewing,
  head left and right, nod yes, shake no, eyebrows up, surprised, sad and cross faces, eyes shut). Each level
  shuffles its moves, never the same twice in a row, and later levels add new ones. Back-and-forth moves are
  counted (3 to 10 times); a small reward comes every 5 seconds of a long hold. The tongue is found from the
  colour around the mouth, so a grown-up can also tap Done for tongue moves.
- **Pointing without the pointer finger:** hand games follow the pointer finger, else any straight finger, else the
  whole hand. Finger Numbers lets any finger or the whole hand draw when the level's finger is not seen for 2
  seconds. A grown-up setting makes the whole hand point always.
- Every game opens with "How to play" steps.
- Holds go 5, 10, 15, 20 and 25 seconds, level by level. Balloon Breeze and Sky Glide use all five vowels, after
  a short voice check that learns the child's own A, E, I, O and U. Air Letters starts with the alphabet in order.

### Improved
- **Microphones:** headsets, external and phone microphones are followed when plugged in, unplugged or switched;
  a voice during the room check, or while a new microphone connects, is no longer learnt as room noise (which hid
  quiet speech); a learnt room that is too loud corrects itself in the next quiet moment.
- The voice check ignores a wrong sound or one sound said for every prompt, instead of learning it.
- Sky Glide's *Stop and say* waits for the ring's sound even when the bird is already at its height.
- Balance Tray replaces fallen fruit at once; Animal Moves keeps a pose through small wobbles.
- Plain game words everywhere: no therapy terms, percentages or decimals on the child's screens.

## 5.0.0 (2026-11-03)

A livelier look in every game, better writing in the air, and a choice of who checks the words.

### New
- **Animated scenery in all nine games** (`js/kit/scene.js`): turning suns, drifting clouds, flocks, butterflies,
  bees, rainbows, fish schools, jellyfish, coral, northern lights, shooting stars, planets and a rocket. The home
  tiles are alive too. "Less movement on screen" still stills them.
- **Buddy** (`js/kit/buddy.js`) replaces the stick figure in Animal Moves: a round little kid in a giraffe, bird,
  palm tree, frog or flamingo costume who follows the child's body and shows each pose.
- **Word Garden has two ways to play**, chosen on the level card. *Game listens*: right word, a flower blooms;
  otherwise "Try again" or "Next word". *Grown-up checks*: "Said it", then Clear or Try again.
- Rewards: rays, rings of light, sparkles, confetti and characters that bounce and blink.

### Improved
- **Writing in the air:** a filter removes camera shake without lag; quick strokes between camera frames count;
  losing the hand for a moment no longer lifts the pen; the game stays on the hand that is writing; movement is the
  same across as up and down; a finger pointing partly at the camera still reads as straight. When a child is stuck,
  there is a little more room for error and a spark shows the way.
- The letters sit on a magic slate with a rainbow ink, moving arrows and a thread from the hand to the start.

### Removed
- JSON export buttons, technical names in session reports, and library and format names in About.
  Results still reach LinguaLink360 in the background as before.

### Fixed
- The public site served project files (`/docs`, `/integration`, Markdown files, `package.json`). Now private.
- The word recogniser listened to the browser's default microphone, not the game's. It now gets the game's own.
- A recogniser that hung could count against the child. It is now replaced, then given up on, and a child is never
  marked down for it.
- Word Garden counted one try too many in its results after a miss.
- "Skip" did nothing while the reward card was showing. It now goes to the next item.
- The Urdu font was missing from the offline files.
- The Laravel guide listed only five of the nine games in its code samples.
- The on-device speech pack is no longer downloaded by the game, because in testing it returned no words.

## 4.0.0 (2026-11-02)

Therapy tuning of the voice games, four new games, and progress that can be seen level by level.

### New games
- **Air Letters:** write letters in the air with a moving hand. Each finished letter pops up with its picture
  and word, and is spoken ("B for Ball"). The last level spells whole words.
- **Finger Numbers:** write numbers with a different finger each level, then show 1 to 10 fingers.
- **Balance Tray:** hold a tray with two hands while fruit lands on it, with heavier and uneven loads.
- **Animal Moves:** whole-body poses (giraffe, bird, palm tree, frog, flamingo) with body tracking.

### Changed
- **Balloon Breeze** recognises the vowel. Only the sound asked for ("aaa", "eee", "iii", "ooo", "uuu") blows up
  the balloon, in visible steps. Noise, claps, hissing and whispering do nothing. The match tightens level by level.
- **Sky Glide** now steers with "eee" up and "aaa" down, and flies straight in silence. Quiet voices and whispers
  count. New way to play: **Stop and say**, where the bird waits and asks for each sound.
  Pitch measurements are gone from its results.
- **Fish Feast** has a clear ladder: holds grow move by move (1 s up to 6 s), and levels ask for bigger movements.
  Pout detection also uses how narrow the mouth gets. The treat swells while holding, and Pip grows.
- **Word Garden** practises all sounds by default, with new /t/, /m/, /b/ and /f/ words. Short words such as "pig"
  now count, and a hiss alone does not.
- The result card shows the main therapy number against last time. Grown-ups > Progress shows first and latest
  for each level played.
- Smoother entrances and result reveals. Home is two columns on phones.

### Fixed
- Saved settings kept Word Garden on /s/ only, even after a sound was no longer chosen on purpose.
- The server let browsers reuse old code for an hour; every file is now checked on each load.

## 2.0.0 (2026-10-31)

A redesign for children and a fix for every issue in the v1 QA report (IDs below refer to it).

### New
- Splash screen with Lumi and a loading bar, then "Tap to play".
- Child-friendly home: one big tile per game, stars earned, no level lists.
- A level map for each game. Levels open one by one; locked levels say how to open them.
- Sticker book: 25 stickers, one per level, won with 2 or more stars.
- Rewards on the result screen: new sticker, "Level 2 is open!".
- Grown-ups area (hold 2 seconds): readable session reports with charts, Save as PDF, JSON export,
  progress per game, choose any level, settings, clear data.
- Each game has its own sound palette, gentle background music (never while a microphone game
  listens), and varied spoken praise.
- Balloon Breeze practises different sounds round by round ("aaah", "ooo", "eee", "mmm").
- Sky Glide measures the voice range once per visit and reuses it.
- Installable app with icons, and offline play (service worker).
- Node server with correct file types, compression, caching and security headers; Render blueprint.
- Browser test suite (`npm run test:e2e`) and 11 new unit tests.

### Fixed
- **C1** Camera games took 56–110 s to start. The camera library and models now ship with the app,
  load with a progress bar, start loading when the game's map opens, and are reused for every level.
- **C2** Leaving a game while it loaded left a hidden game running that saved a fake result.
- **C3** Word Garden scored only the words answered (2 of 5 gave 100 and 3 stars).
- **C4** Pitch detection took 18 ms per frame; it now takes about 0.4 ms, 20 times a second, in Sky Glide only.
- **H1** Word Garden could hear its own spoken word as the child's attempt.
- **H2** The result screen waited for the server; it now appears at once and unsent results are retried.
- **H3** Results were reported as sent to LinguaLink360 when they could not be; delivery is now confirmed.
- **H4** Sky Glide reported an invented pitch range when the child was silent.
- **H5** Urdu mode was mostly English; every string and every game text is now translated.
- **M1** Balloon Breeze celebrated a failed round.
- **M2** Fish Feast therapist mode timed out after 6–8 s; it now waits, with Done and Not yet.
- **M3** Word Garden highlighted the wrong letters for /s/ ("Wash", "is").
- **M4** Custom word lists ignored the level.
- **M5** The privacy note said "nothing is recorded" although Word Garden keeps the last try.
- **M6** All 25 levels were listed at once with no progression.
- **M7** The app could not be installed or used offline.
- **M8** The hub waited for Google Fonts before showing anything.
- **M9** The phone hub was 4,193 px tall.
- **L1** The countdown and calibration could not be paused.
- **L2** "Auto difficulty" pushed a result figure off the screen.
- **L3** The Firefly touch cursor stayed after the finger lifted.
- **L4** The intro could name the wrong controls.
- **L5** The settings window was not keyboard friendly (now native dialogs).
- **L6** Reduced motion only affected the menus; the game scenery now stands still too.
- **L7** Unknown `?sound=` values were accepted.
- **L8** The docs disagreed on the number of tests.

### Changed
- Result format: added `result_id`; `suggestion` can be `unfinished`.
- `vendor/mediapipe/vision_bundle.mjs` renamed to `vision_bundle.js`.
- Start scripts use Node (`npm start`); Python still works.

## 1.0.0
First version: five games, 25 levels, sensors with touch fallback, automatic difficulty, results for LinguaLink360.
