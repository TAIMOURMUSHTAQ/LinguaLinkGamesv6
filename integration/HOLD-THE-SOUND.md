# Hold the Sound in LinguaLink360 (Laravel)

**Hold the Sound** is a game from version 6.9.0, with the key `sustain`. The patient holds one sound
for longer and longer. The therapist assigns the sounds to practise and reads the results. The
patient never sees any numbers.

This guide adds to [LARAVEL.md](LARAVEL.md). The iframe page, the result route and the
`game_sessions` changes described there are reused as they are.

---

## 1. How it works

| | |
|---|---|
| Modules | `a` "aaa", `e` "eee" (as in *see*), `o` "ooo", `u` "uuu" (as in *moon*), `m` "mmm" (lips closed), `s` "sss", `h` "haaa" (a breath, then "aaa") |
| Levels per module | 4: hold for 5, 10, 15 and 20 seconds |
| Checkpoint | Half of the level's time (2.5, 5, 7.5 and 10 s). A break before it sends the hold back to 0. A break after it sends the hold back to the checkpoint. |
| Break | The sound stops for more than 0.3 s, or another sound is made |
| Practice | One try from Start to the full hold (**successful**), or until the patient taps **Stop** (**failed**). Leaving with ✕ sends nothing. |
| Next level | Opens after **3 successful practices** of the current level. Failed practices are counted but never count towards the 3. |
| Patient sees | Pictures, and dots for the successful practices of this level (●●○). No numbers, no report, no spoken instructions. |
| Therapist gets | One result per practice (section 5) |

## 2. Register the tool

Add one row to the My Resource tools table:

| key | title | category | input |
|---|---|---|---|
| `sustain` | Hold the Sound | Speech > Voice (sustained phonation) | microphone |

Assignment settings:

| setting | values | meaning |
|---|---|---|
| `module` | `a` `e` `o` `u` `m` `s` `h` | The sound to practise. Required. |
| `level` | 1 to 4 | The level the therapist opens. The patient can also play the levels below it. |

To practise several sounds, make one assignment per module. Each assignment is one tile on the patient's
dashboard, for example "Hold the Sound · A" and "Hold the Sound · M".

## 3. Database

Use the `game_sessions` columns from LARAVEL.md, plus one table for the practice counts per
patient, module and level. The 3-success rule and the patient's level follow the patient across devices,
so the server keeps them, not the browser.

```php
// database/migrations/2026_12_01_000000_create_sustain_progress.php
Schema::create('sustain_progress', function (Blueprint $table) {
    $table->id();
    $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
    $table->char('module', 1);                          // a e o u m s h
    $table->unsignedTinyInteger('level');               // 1..4
    $table->unsignedSmallInteger('successes')->default(0);
    $table->unsignedSmallInteger('failures')->default(0);
    $table->timestamp('last_practice_at')->nullable();
    $table->unique(['patient_id', 'module', 'level']);
});
```

## 4. Opening the game

In `PlayController::show`, for a `sustain` assignment, send the module, the level and the counts so far:

```php
$module = $assignment->settings['module'];             // a e o u m s h
$level  = $this->sustainLevel($patient, $module, $assignment->settings['level'] ?? 1);
$row    = SustainProgress::firstOrNew(['patient_id' => $patient->id, 'module' => $module, 'level' => $level]);
$last   = SustainProgress::where('patient_id', $patient->id)->where('module', $module)->max('last_practice_at');

$query = [
    'game'       => 'sustain',
    'module'     => $module,
    'level'      => $level,
    'done'       => $row->successes,                   // successful practices of this level so far
    'fails'      => $row->failures,                    // failed practices of this level so far
    'last'       => $last ? Carbon::parse($last)->toIso8601String() : null,
    'assignment' => $assignment->id,
    'session'    => $session->id,
    'embedded'   => 1,
    'parent'     => url('/'),
];
```

`sustainLevel()` picks the patient's current level: the highest level the patient has opened (3
successes on the level below it), and never below the therapist's `level`:

```php
private function sustainLevel(Patient $p, string $module, int $assigned): int
{
    $level = max(1, min(4, $assigned));
    for ($l = $level; $l < 4; $l++) {
        $ok = SustainProgress::where(['patient_id' => $p->id, 'module' => $module, 'level' => $l])->value('successes') ?? 0;
        if ($ok < 3) break;
        $level = $l + 1;
    }
    return $level;
}
```

Optional: `modules=a,m` limits the module choice to the assigned modules when the game's own map is shown.
Embedded, the game opens the given module directly, so this is rarely needed.

## 5. The result (one per practice)

Every practice sends the standard result (`schema: lingualink.game_result/v1`) with `game: "sustain"`.
It is sent by the postMessage and acknowledgement flow in LARAVEL.md §6.
The game keeps no copy in the device's history.

`metrics`:

| field | meaning |
|---|---|
| `module`, `sound` | the module (`a`…`h`) and its sound (`aah`, `eee`, `ooo`, `uuu`, `mmm`, `sss`, `haa`) |
| `target_hold_sec`, `checkpoint_sec` | the level's hold and checkpoint (5/2.5, 10/5, 15/7.5, 20/10) |
| `completed` | `true`: the full hold was reached. `false`: the patient tapped Stop. |
| `stopped` | `true` when ended with Stop |
| **`longest_hold_sec`** | the longest unbroken hold in this practice |
| **`voice_breaks`** | the number of breaks |
| `breaks_before_checkpoint`, `breaks_after_checkpoint` | the breaks split at the checkpoint |
| `average_hold_sec`, `holds` | the average of the holds of 0.5 s or more, and how many there were |
| `checkpoint_reached`, `time_to_checkpoint_sec` | whether the checkpoint was reached, and after how long |
| `right_sound_pct` | the share of sound time that was the right sound |
| **`level_successes`**, **`level_failures`** | the counts for this module and level, including this practice (the server's counts sent in `done`/`fails`, plus this visit's practices) |
| `practices_to_pass` | 3 |
| `level_passed` | `true` once `level_successes` reaches 3 |
| `days_since_last_practice` | whole days since the last practice of this module (from `last`), `null` for the first one |
| `starts_without_breath` | H only: how often "aaa" was started without the breath "h" (it does not count) |

`level` is the level (1 to 4). `settings.module` repeats the module.

### Storing it

In `storeResult`, accept `sustain` and levels 1 to 4. Then update the counts, using the server's own
counts rather than the game's:

```php
'game'  => 'required|in:breeze,glide,pitch,shapes,sustain,mouth,firefly,garden,letters,numbers,balance,body',
'level' => 'required|integer|between:1,' . ($request->input('game') === 'sustain' ? 4 : 10),
```

```php
if ($data['game'] === 'sustain') {
    $m   = $data['metrics'];
    $row = SustainProgress::firstOrNew(['patient_id' => $session->patient_id, 'module' => $m['module'], 'level' => $data['level']]);
    $data['completed'] ? $row->successes++ : $row->failures++;
    $row->last_practice_at = now();
    $row->save();
}
```

Store `result_id` with a unique index and ignore repeats, because results are retried from the outbox
(LARAVEL.md §8). Otherwise one practice is counted twice.

## 6. Therapist report

The patient never sees these numbers. Show them in Patient Reports, per module and level:

- **Longest hold**: the best `longest_hold_sec`, and its trend over practices.
- **Voice breaks**: `voice_breaks` per practice, with the split before and after the checkpoint.
- **Practices**: successful and failed (`sustain_progress`), and "3 of 3: level passed".
- `average_hold_sec`, `time_to_checkpoint_sec` and `right_sound_pct` per practice.
- **Days since last practice**: flag a module that has not been practised for more than N days (the
  clinic chooses N, for example 3). The flag can also drive a reminder to the patient.

## 7. Testing without LinguaLink360

On the standalone site (for example Render), Hold the Sound shows a module choice on its map with all seven
modules, and counts practices on the device. Two test-only parameters help:

- `?debug=1` shows, on the patient's card, the exact result that would be sent to the therapist. **Never
  put it in patient links.**
- `?module=a&level=2&done=2` opens the game as LinguaLink360 would, with 2 successes already on level 2.

## 8. Limits of this version

- **O and U:** both are said with round lips and sound alike to the microphone, so the game judges them
  against each other. A sound clearly closer to the partner is a break. A sound too close to call is neither
  right nor a break. Tested with recorded voices of a man, a woman and a child, but not yet with real patients.
- **S:** detected by a sharp hiss centred high (above about 4.2 kHz). A "shhh", an "fff" or a whisper is a
  break. Headsets that cut the sound above about 4 kHz (Bluetooth hands-free mode) cannot hear an "sss" at all.
  Use the device's microphone or a wired headset.
- **H:** the breath must come just before the "aaa" (within about half a second), and again after every break.
