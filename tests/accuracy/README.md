# Checking voice recognition with real voices

The automated tests use **generated** voices. They show that the game logic works, but not that a real
patient will be recognised. This folder measures that with **real recordings**:

1. Record volunteers with the internal voice recorder.
2. Run the accuracy checker on the recordings.
3. Read the report. Any module below a pass mark needs tuning before patients use it.

Recordings never leave the computer they are on. Nothing is uploaded.

---

## 1. Recording

**Who:** volunteers such as staff and family, not patients. Each one needs written consent (a parent or
guardian for a child). Aim for **at least 12 people**:

| Group | How many | Why |
|---|---|---|
| Men | 3 or more | low voices |
| Women | 3 or more | the voice pitch where O and U are hardest to tell apart |
| Children 7–12 | 3 or more | high voices; most of the patients |
| Children 3–6 | 2 or more | if they can hold a sound |
| Anyone with a breathy, hoarse or nasal voice | 1 or more | closer to many patients |

**Where and how:** record each person on the device patients will use, mostly phones. If possible, record
some people twice: once in a quiet room and once in a normal room with some background sound. Use the
device's own microphone or a wired headset, **not a Bluetooth headset** (in call mode it cuts the high
sounds that make an "sss").

**Steps:**

1. On the games server, open `/lab/record.html`. Locally it is always available. On Render, set `LAB=1`.
2. Tick consent, then enter a speaker **code** (for example `S01`, never a name), the age group, sex,
   device, microphone and room.
3. Start the microphone and record each prompt. About 15 minutes per person.
   - **Room:** stay quiet for 6 s.
   - **A, E (egg), E (see), O, U, M, S, H:** hold each sound steadily for the whole bar (8 s), twice.
   - **Decoys:** "maaa", "shhh", "fff", a whispered "aaa", and normal talking. These must *not* count.
     They test that the games are not fooled.
4. Play each clip back. Redo it if the sound was wrong, cut short or had a loud noise in it.
5. Download the ZIP and keep it in the team's secure folder.

## 2. Running the checker

On the development computer, with the games server running (`npm start`):

```
node tests/accuracy/check.mjs path/to/voices_S01_....zip path/to/voices_S02_....zip
```

- Each speaker takes about 5 minutes, because the recordings play through Chrome's microphone in real time.
- `--parallel 2` (or 3) checks several speakers at once.
- `--only S01` checks one speaker.

The report is written to `tests/accuracy/out/` (git-ignored) as Markdown and JSON. It contains numbers
only, no audio.

To try the checker without real recordings:

```
node tests/accuracy/make-sample.mjs
node tests/accuracy/check.mjs tests/accuracy/out/samples/*.zip --parallel 3
```

## 3. Reading the report

Every module (A, E, O, U, M, S, H of Hold the Sound) is measured twice:

- **Fresh:** a first practice, when the game does not know the voice yet.
- **Learned:** after the game has learnt the speaker's own A, E, O and U, as it does in play.

| Column | What it means | Pass mark |
|---|---|---|
| Recognised | Of the time the target sound is being held, how much counts as right | 90% or more |
| Completes 5 s | Of the steady 8 s recordings, how many complete a 5 s practice | 90% or more |
| Breaks per hold | False breaks in a steady recording | 0.2 or fewer |
| False acceptance | How much of every other sound wrongly counts as the target | 5% or less |
| Worst look-alike | The other sound that most often counts wrongly | none |
| Wrong sound held | Another sound that wrongly held up to the checkpoint (2.5 s) | none |

The **By speaker group** table shows the same per group (man, woman, child, ...). A module that fails for
one group, for example women, points straight at what to tune.

## 4. When a module fails

1. Find the module, the phase and the group that fail, and the worst look-alike.
2. Listen to that speaker's recordings: a wrong or unclear recording is not a recognition fault.
3. Tune the recognition (`js/kit/sustain.js`, `js/kit/mic.js`, `js/kit/vowel.js`) and run the checker
   again on **all** recordings. A change that helps one group must not hurt another.
4. Keep the reports. They show how accuracy changed over time.

Never trust the game's decisions for clinical use until the report passes for the patients' age group.
