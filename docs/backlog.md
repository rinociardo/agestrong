# AgeStrong: backlog

17 Dec 2026 · Phase 0

Ranked within each phase: build top to bottom. Each item names the requirement
it implements and how we check it is done. Phase 1 is detailed; later phases are
coarser and will be refined at the start of each phase. "Arch §n" points to
`docs/architecture.md`.

Sizes: S (under half a day of Claude Code work), M (about a day), L (several
days).

---

## Phase 1: Train from the app (replaces paper)

**Phase goal (acceptance):** Rino completes a full Session A and a Session B on
his iPhone in the basement with Wi-Fi off. Every set is saved. The log exports
as CSV matching the Workout log spreadsheet columns. Logging a set takes at most
2 taps.

**Blocked by:** nothing; Q1–Q3 were answered on 17 Dec 2026.

**Status (20 Dec 2026, after checkpoint 3):**
- Checkpoint 1 approved (19 Dec 2026): P1-01, P1-03 to P1-08 done.
- Checkpoint 2 passed on the iPhone (19 Dec 2026): P1-09 to P1-17 done. The
  sound fix after the silent switch was confirmed in the checkpoint 3 test.
- Checkpoint 3 passed on the iPhone (20 Dec 2026): P1-18 to P1-20 done.
- P1-02 done (20 Dec 2026): a Cloudflare Worker with static assets
  (`wrangler.jsonc`, `.assetsignore`) at `https://agestrong.rinociardo.com`.
  Checked with curl: app files 200, repo-only files 404.
- Installed on the iPhone from the new address and `tailscale serve` stopped
  (20 Dec 2026). Next: P1-21 (acceptance on the new address, Rino), P1-23 (animated figures, before Phase 2),
  P1-22 (after acceptance).

| # | Item | Implements | Size | Acceptance check |
|---|---|---|---|---|
| P1-01 | **App shell and PWA.** `index.html`, `styles.css` (large text, high contrast, 48 px targets, portrait), manifest, icons, cache-first `sw.js` with an "update ready" banner, `package.json` scripts, README. | NFR-1, NFR-2, NFR-9 | M | Installs to the iPad and iPhone home screen. With Wi-Fi off, it opens to Today in under 2 s. Banner appears after a new deploy, never during a session. |
| P1-02 | **Hosting at the final address.** Cloudflare Worker (static assets) on `rinociardo/agestrong`, custom domain `agestrong.rinociardo.com` (decided, Q1). Set up 20 Dec 2026 (`wrangler.jsonc`). | NFR-5 | S | The URL serves the app over HTTPS; a push to `main` publishes within minutes. |
| P1-03 | **Strings file.** `i18n/en.json` and a `t(key, params)` helper; no UI text in code. | FR-18 | S | A test fails if a UI module contains a literal user-facing string; every key used exists in `en.json`. |
| P1-04 | **Schemas and validator.** JSON Schemas for exercises, sessions, environments, equipment and records; the subset checker `validate.js`; boot-time validation with "last valid copy" fallback and an error line. | NFR-7 | M | Unit tests: valid files pass, each broken sample fails with a readable message. A deliberately broken `exercises.json` still lets the app open with the cached copy. |
| P1-05 | **Storage layer.** IndexedDB wrapper, `records.js` (id, createdAt, HLC `updatedAt`, `deleted`, `deviceId`, `profileId`, `v`), indexes, `navigator.storage.persist()`. | NFR-2, NFR-3, NFR-4 (prep) | M | Unit tests: every write sets all sync fields; HLC stamps strictly increase even with the clock set back; delete = tombstone. Data survives closing the app and restarting the iPhone. Settings shows the persistence status. |
| P1-06 | **Environments and equipment.** Seed `environments.json` (Delaware basement with the full list, Italy empty) and `equipment.json`; screen to add, rename and edit environments and equipment; user records override seed (Arch §4.4). | FR-14 | M | Both environments appear. Adding "Hotel" with one band works and survives a reload. Renaming Italy keeps its sessions linked. |
| P1-07 | **Exercise library.** Seed `exercises.json` (7 warm-up moves + the 21 session exercises) from the plan doc and the Exercises CSV (Arch §9); Library screen to view and edit (name, pattern, muscles, equipment, knee/spine load, cues, pictures, ladder, alternatives); reset to built-in. | FR-15, FR-16 | L | Tests: all entries validate; every alternative and ladder reference exists; every exercise has a bodyweight route; none breaks a hard rule. Rino reviews the library on the iPad and confirms it matches the paper plan. |
| P1-08 | **Pictures.** 25 start/end figure pairs drawn as SVG by the pose renderer `figure.js` plus pose data, in the style of the reference PNGs in `private/figures/` (Arch §9.3, Q3). | FR-5 | L | Every exercise in A, B and the warm-up shows two pictures that Rino recognises. Readable at arm's length on the iPhone in the basement. |
| P1-09 | **Hard safety rules, Phase 1 part.** `safety.js` final filter on the library (no jump/hop/pivot, no sit-ups, crunches, loaded twist or loaded flexion); hinge cards carry the "not in the first hour after waking" note; a **Stop: something's wrong** button on every card with the red-flag list, ending the session with the doctor message. | Hard safety rules | M | Unit tests: an exercise tagged `jump` never appears in a plan or a swap list. Tapping Stop and a red flag ends the session, shows the message, and logs it. |
| P1-10 | **Today's session (A/B alternation).** Today screen: environment (one tap, remembers last), next type = opposite of the last completed session, warm-up + exercises from `sessions.json` in order and pairs; targets pre-filled from the last logged values, else the library; environment fitting to alternatives / bodyweight with a one-line reason. | FR-3 (without readiness), FR-14, NFR-8 (Phase 1 part) | M | After a completed A, Today proposes B, and vice versa; a skipped day changes nothing. In Italy, every exercise is bodyweight or home items, each with its reason line. Two sessions in one day are refused. |
| P1-11 | **Exercise card.** Large card: name, start and end pictures, 2–3 cues, equipment and load, sets × reps or seconds, tempo, safety note; next/previous; position in session ("3 of 9"). | FR-5, NFR-1 | M | Readable from 1.5 m on the iPad in the basement; every target is visible without scrolling on the iPhone. |
| P1-12 | **Set logging in ≤ 2 taps.** Reps or seconds and load pre-filled with the target; **one tap logs the set as done**; + and − adjust before logging; written to IndexedDB at once; undo the last set. | FR-6, NFR-2, NFR-9 | M | Logging a set as prescribed = 1 tap; with one adjustment = 2 taps. Killing the app right after a tap loses nothing. |
| P1-13 | **Difficulty, pain flag and note.** After the last set: one tap 1–5, optional pain flag (no, knee, back, other), optional note in a large text field (keyboard dictation). Stored as Exercise result with `nextTarget` = same and reason `phase1.repeat`. | FR-6, NFR-8 | S | One tap records difficulty; a dictated note is saved; the record has its reason. |
| P1-14 | **Timers and screen awake.** Rest timer between pairs (60–90 s from the template; +15 s / skip), hold timer for planks and stance; beep, voice and screen flash at the end; Wake Lock during the session, with a status icon. | FR-7 | M | Rest timer starts automatically after a pair's last set and announces the end with Wi-Fi off and the silent switch on (or explains why not). The screen does not sleep during a 40-minute session (iOS 18.4+). Returning from background shows the correct remaining time. |
| P1-15 | **Rhythm cues.** Spoken or beeped tempo per exercise ("down, 2, 3, up") following its tempo field; rest and hold announced by voice; mute on the card and in Settings. | FR-20 | M | A 3-1-1 tempo plays as expected on the iPhone; mute silences it at once; works offline. |
| P1-16 | **Resume and crash safety.** In-progress session restored on reopening at the same exercise and set. | NFR-2 | S | Close the app mid-session, reopen: "Resume session" returns to the exact set with earlier sets intact. |
| P1-17 | **Session summary.** What was done (sets, loads, reps, duration), what changed versus last time (per exercise), what the next session will be ("Session B, same targets"); **Save backup** button. | FR-8 | S | After a session, the summary matches the logged sets; the comparison names each exercise with a change. |
| P1-18 | **Export and print.** JSON of everything; log as CSV with exactly the Workout log spreadsheet's columns (from the Exercises/Log CSV headers, Q3); print a session as a sheet like the paper one (print CSS). Backup reminder on Today after 7 days. | FR-17, Arch §8.1 | M | CSV opens in the spreadsheet and its columns line up with the existing log; a synthetic fixture test checks the header row. Printed sheet fits one A4/Letter page. |
| P1-19 | **Restore from JSON, and wipe detection.** Import a JSON export (replaces this device's data after a confirmation); detect cleared storage and offer restore. | FR-17, Arch §8.1 | S | Export on the iPad, import on the iPhone: identical history. Clearing site data then reopening shows the restore message. |
| P1-20 | **Profile and settings.** Profile (name, birth year, height, conditions switches defaulting on), units (lb for dumbbells and cords, kg for body weight and grip, switchable), sound, voice, wake-lock; first-run screen with the "add to home screen" explanation; install banner in a Safari tab. | NFR-10, NFR-1, Arch §4.5, §8.1 | S | Switching units changes every display without changing stored values; the banner shows in Safari and not in the installed app. |
| P1-21 | **Acceptance run.** Rino trains Session A and Session B on the iPhone in the basement with Wi-Fi off; we compare the export with the paper log. | Phase 1 acceptance | S | All four acceptance criteria above met. Rino says "accepted". |
| P1-23 | **Animated figures (Rino's request, 19 Dec 2026; after P1-21, before Phase 2).** Redraw all 25 poses on one shared skeleton, with the same joints in the start and end positions (14 poses don't match today: hip-hinge, fast-sit-to-stand, split-squat, one-arm-row, romanian-deadlift, farmers-carry, ball-dead-bug, side-plank-knees, goblet-box-squat, ball-hamstring-curl, pallof-press, bird-dog, modified-curl-up, heel-to-toe-walk). On the exercise card, animate start ↔ end when the exercise starts, timed to its tempo and in step with the rhythm cues. Respect "reduce motion"; keep the still start → end pair as the fallback. | FR-5, FR-20 | M | A test checks every pose's start and end have the same joints. On the iPhone, each card's figure moves in time with "down, 2, 3, up". With Reduce Motion on, the still pair shows. |
| P1-22 | **Import the Workout log history (after acceptance).** One-time import of the spreadsheet CSV into sessions, set logs and results, matching exercises by name, with a preview and a report of unmatched rows. | FR-16 | M | Every row imported or listed as unmatched; totals per exercise match the spreadsheet. Tested on a synthetic CSV; the real one stays in `private/`. |

---

## Phase 2: It decides

**Phase goal (acceptance):** scripted test cases pass (knee pain 4 → amber, one
set fewer, split squat swapped; difficulty 2 at the top of the range → next
dumbbell up; pain twice → alternative); with no check-in the plan matches
Phase 1; every change shows its reason.

| # | Item | Implements | Acceptance check |
|---|---|---|---|
| P2-01 | **`docs/rules.md`**: every rule, threshold and its rationale, written and reviewed **before** the code (ATBD habit). | NFR-11 | Rino reviews and approves it. |
| P2-02 | **`rules.json` + `rules.schema.json` + predicate evaluator**; hard groups required by the schema. | NFR-7 | Unit tests for every predicate; a rules file without the hard groups is rejected. Changing a threshold in the file changes behaviour with no code change. |
| P2-03 | **Check-in screen**, ≤ 8 taps: sleep, energy, mood, soreness on a body outline, pain 0–10 ×3, minutes, environment, red flags; skippable with "assuming all normal". | FR-1 | Completed in under 60 s on the iPhone, ≤ 8 taps; skipping says so and yields the Phase 1 plan. |
| P2-04 | **Readiness** green/amber/red with a one-line reason; red → light session; doctor advice. | FR-2 | Scripted cases: knee 4 → amber; back 6 → red; sleep 2 + energy 2 → amber; all fine → green. |
| P2-05 | **Session choice rules**: rest day between strength sessions (with the "two days in a row" view on request), missed type next, power first, time fit (drop accessory pairs first at 20–30 min, keep core and balance), lighter week (Arch §5.6), logged walk in the last 24 h → one leg set fewer. Activity logging (walk) on Today. | FR-3, Rules | Scripted cases per rule, each with its reason. |
| P2-06 | **Swap in one tap**: alternatives for the same pattern with the equipment at hand, bodyweight included, filtered by hard rules. | FR-4 | One tap opens the list; a swap is stored with "swapped by you". |
| P2-07 | **Progression** after each session per the table, ladder order, max one step up a week. | FR-9, Hard rules | Difficulty 2 at the top of the range → next dumbbell; 3 → +1 rep; 5 → down one step; second step in the same week refused, with reason. |
| P2-08 | **Substitution**: pain twice in a row, or no step up in 4 weeks → alternative or one change, with reason. | FR-10 | Scripted cases pass; the substitution shows on Today with its reason. |
| P2-09 | **Reasons everywhere**: "why this today" on each card, readiness line, summary of changes; reasons stored frozen. | NFR-8 | Every planned exercise and every target change has a non-empty reason in the record and on screen. |
| P2-10 | **Hinge and waking rule**: ask hours since waking only if a hinge is planned; < 1 h → hinge moved later or swapped. | Hard rules | Scripted case passes. |
| P2-11 | **Speech spike** on the real iPhone and iPad (home-screen app, Wi-Fi on and off). | FR-19, Arch §8.2 | Written result: what works where. |
| P2-12 | **Voice logging**: parser + keyboard-dictation field (+ Web Speech API where the spike shows it works; allowed, Q4); shows what it understood before saving. | FR-19 | Parser tests on 30+ phrasings; "ten reps, difficulty three" fills both fields and waits for a tap. |
| P2-13 | **Scripted acceptance suite** in `tests/`. | Phase 2 acceptance | All pass; with no check-in the plan equals Phase 1's. |

---

## Phase 3: Body data and tests

**Phase goal (acceptance):** the owner's baseline sit-to-stand returns the
leg power and W/kg stated in the requirements (checked by a private test,
Q2); the baseline grip results are placed against the age norms; a week of
scale readings shows one 7-day average and changes no session on its own.

| # | Item | Implements | Acceptance check |
|---|---|---|---|
| P3-01 | `rules.md` extended with the Alcázar leg-power formula, grip norms (source cited), stance norms, 7-day averaging. | NFR-11 | Rino approves. |
| P3-02 | Body measurement entry (sliders and number steppers, no typing), 7-day average, 90-day trend; never changes a plan by itself. | FR-11 | A synthetic week shows one average; no plan changes. |
| P3-03 | Leg power `power.js` with unit tests: P = m·0.9·g·(0.5·h − chair) / (t·0.1). | FR-12, NFR-12 | Public worked example (made up): 10.0 s, 80 kg, 1.70 m, 0.43 m chair → ≈ 297 W, ≈ 3.7 W/kg. The owner's real baseline runs from `tests/private/` (Q2). |
| P3-04 | Guided test screens: sit-to-stand (timer), grip best of 3 per hand with norms, single-leg stance, optional knee extension with the luggage scale; reminder on the first Monday of the month. | FR-12 | Each screen completes without typing; results stored with conditions. |
| P3-05 | History charts: load and reps per exercise, weekly volume per muscle group, tests over time, sessions done versus planned (inline SVG, no library). | FR-13 | Charts match the logged data on a synthetic history. |
| P3-06 | Scale import (format to be chosen when a scale is picked). | FR-11, open question 1 | Later; manual entry first. |

---

## Phase 4: Everywhere

**Phase goal (acceptance):** a set logged on the iPhone appears on the iPad
within a minute, and it works offline then catches up.

| # | Item | Implements | Acceptance check |
|---|---|---|---|
| P4-01 | **Cloudflare Access spike** on the iPhone home-screen app, iPad and Mac (can run any time; no app code). | NFR-4, Arch §8.3 | Signed in after a day, a week and a restart; or switch to the pairing fallback. |
| P4-02 | ~~Decide encryption and email content~~ Decided 17 Dec 2026: no encryption (Q5); no pain or body data in the email (Q6). | NFR-3, FR-21 | Done. |
| P4-03 | Worker + D1 `agestrong` (generic records table), `/api/sync`, `/api/export`, JWT check, fail closed. | NFR-4 | Worker unit tests (merge idempotent, last write wins, tombstones); `wrangler deploy --dry-run` passes. |
| P4-04 | Sync client: push/pull, cursor, status line, never during a set; pull every 30 s while visible. | NFR-4 | iPhone → iPad within a minute; offline sets catch up on reconnect. |
| P4-05 | Weekly backup timer on the desktop (`tools/`), service token in `~/.config`. | NFR-4 | A Sunday run writes SQL + JSON to each mounted backup disk; a restore test succeeds. |
| P4-07 | Italian strings `i18n/it.json`, language setting. | FR-18 | Every screen in Italian. |
| P4-08 | Reminders (training days, monthly tests) as far as iOS web push allows on an installed app. | Phase 4 | A reminder arrives on the iPhone. |
| P4-09 | Weekly report: in-app screen (full) + Worker cron email via Cloudflare Email Workers (no pain or body data, Q6). | FR-21 | Sunday email arrives with sessions done, increases, swaps and next week's focus; the in-app report also shows the body-data trend. |
| P4-10 | Later and separate: Apple Watch heart rate via Apple Health + iOS Shortcut → Worker. | Decisions | To discuss. |
