# AgeStrong: architecture

17 Dec 2026 · Phase 0 · covers all four phases

This document is the design. The requirements are in `docs/requirements.md`
(local only), and the FR and NFR numbers below refer to it. Where a small detail
was left open, a default is chosen here and marked **Default:** so Rino can
correct it. Questions that block a decision are in `docs/questions.md`.

---

## 1. What we take from WaterWise, and where AgeStrong differs

I read WaterWise from the desktop copy (`~/Projects/waterwise`, copied from the
laptop on 14 Dec 2026). GitHub has the same last commit (`d9434e3`, v1.17.0); the
desktop copy also holds the uncommitted v2 plan and the `sync.js` stub. The
laptop did not answer over ssh today, so anything newer than
14 Dec on the laptop was not seen. WaterWise has **no CLAUDE.md**: its brief
lives in `README.md` and `docs/V2-PLAN.md`. I also read Trails, which has
already made the moves AgeStrong will make (Cloudflare Pages, a Worker, iPhone
PWA limits).

### Reused as is

| From WaterWise | Why it fits |
|---|---|
| Plain ES modules, no build, no dependencies, `python3 -m http.server` | Nothing to install or upgrade. Rino can read every file. |
| `index.html` + `styles.css` + `manifest.webmanifest` + `sw.js` + `icons/` at the root, relative `./` paths | Runs unchanged at a root domain or in a folder. Trails proved the move. |
| A pure model module (no DOM), unit-tested | Becomes `js/engine/`: rules, progression, formulas. |
| Test harness: `tests/tests.js` with `check/eq/near`, run headless by `tests/run.js` and in a browser by `tests/tests.html` | No test framework needed. |
| **The log is the source of truth.** Derived state is rebuilt from the log, never mutated in place. | Next targets, history and weekly volume are all computed from set logs and results. Correcting a log entry then corrects everything after it. |
| Seed data is code, user data is data (`mergeSeed`) | The library and environments are seeded from JSON in the repo; Rino's edits are stored as user records that win over the seed (§4.4). |
| Ordinal inputs where numbers would be fake precision (Wet/Moist/Dry buttons) | Difficulty 1–5, soreness none/light/strong, readiness green/amber/red. |
| Backup reminder ("Download backup" every 14 days) | Kept, and made more frequent until Phase 4 sync exists (§8.1). |
| The ATBD habit: one document stating every rule and formula, updated **before** the code | `docs/rules.md` (NFR-11), written in Phase 2 and extended in Phase 3. |
| v2 sync plan: Worker + D1, unique ids, append-only log, last write wins, hybrid logical clock stamps, tombstones | Adopted from day one (§6). |
| Bump `CACHE` in `sw.js` on every release | Same rule. |

### Where AgeStrong must differ

| WaterWise | AgeStrong | Reason |
|---|---|---|
| One JSON object in `localStorage` | **IndexedDB**, one store per record type | A write at every set (NFR-2) must not reserialise the whole history. Several years of set logs outgrow localStorage's ~5 MB. Records must carry sync fields individually (NFR-4). |
| Network-first service worker | **Cache-first shell, background update**, "update ready" banner shown only outside a session | In a basement with weak Wi-Fi, network-first waits for a slow request before falling back, which breaks NFR-9 (open in under 2 s). Cache-first keeps the reason WaterWise chose network-first (fresh code during development) by updating in the background and offering a reload. |
| Model constants in `DEFAULT_CFG` in JS | **Rules, library, environments, equipment and session templates as JSON files with schemas** | NFR-7: Rino edits them without touching code. |
| Sync access by a secret garden id, paired by QR code | **Cloudflare Access** in front of the API (NFR-4) | Health data deserves an identity check, not just a bearer secret. WaterWise's pairing token survives here as the fallback if Access misbehaves in the iPhone home-screen app (§8.3). |
| Field-level last-write-wins doc (`fields/log/dead`) | **Record-level** last-write-wins with a `deleted` flag | One user, few concurrent edits. Whole records are simpler to store in D1 and to reason about. Set logs are append-only in practice. |
| GitHub Pages first, custom domain later | **Cloudflare Pages at the final address from Phase 1** (decided, Q1) | Storage belongs to an origin. Moving from `rinociardo.github.io` to `agestrong.rinociardo.com` strands the on-device data. Trails had to build a "moved" banner and an export/import checklist for exactly this, and WaterWise kept v1 on GitHub Pages to avoid it. `rinociardo.github.io` is also shared with Rino's other apps. |
| Flat `js/` | `js/engine`, `js/data`, `js/ui`, `js/sync` | More modules; the split keeps the engine provably free of DOM and storage. |
| Vibration (FR-7) | **Sound, voice and a screen flash on iPhone and iPad** | iOS has no `navigator.vibrate` (found in Trails). Vibration is used where the platform offers it. |

---

## 2. Stack

- **Client:** HTML, CSS, ES modules (ES2022). Targets Safari on iPadOS/iOS 17.4+
  (Wake Lock in home-screen apps needs 18.4; see §8.4) and current desktop Safari
  and Chrome.
- **No runtime dependencies.** Small helpers are written here: an IndexedDB
  wrapper (~150 lines), a JSON Schema checker for the subset we use, a CSV
  writer, an SVG stick-figure renderer.
- **Dev tools:** Node 24 (already on the desktop) only to run tests. Python for
  the local server. `wrangler` for the Worker in Phase 4 (installed on the laptop
  today; needs installing on the desktop then).
- **Hosting:** static files. A Cloudflare Worker with static assets, connected to
  `rinociardo/agestrong` (every push to `main` runs `npx wrangler deploy`, no build),
  at `agestrong.rinociardo.com` (decided 17 Dec 2026, Q1). 20 Dec 2026: a Worker and
  not Pages, because Cloudflare's "connect to GitHub" now creates Workers.
  `wrangler.jsonc` serves the repo root (`assets.directory = "."`, no Worker code);
  `.assetsignore` keeps `.git`, `tests/`, `tools/`, `docs/`, `private/`, the
  Markdown files, config files and any stray data files out of the upload. Like
  Pages, `/index.html` redirects to `/`. Phase 4 adds a Worker and a D1 database on the same Cloudflare account.

---

## 3. Folder layout

```
agestrong/
├── CLAUDE.md                 project brief for Claude Code
├── README.md                 what it is, run, test, deploy (Phase 1)
├── index.html  styles.css  manifest.webmanifest  sw.js
├── package.json              "test": node tests/run.js, "serve": python3 -m http.server 8080
├── icons/
├── i18n/
│   └── en.json               every UI string (FR-18); it.json in Phase 4
├── data/                     seed data: public, non-personal, edited without code (NFR-7)
│   ├── rules.json            readiness, session choice, progression, substitution, hard safety
│   ├── exercises.json        library: 7 warm-up moves + the session exercises
│   ├── sessions.json         templates: warm-up, A, B, light; order and pairs
│   ├── environments.json     Delaware basement, Italy
│   ├── equipment.json        items, each in one environment
│   └── norms.json            grip age norms, leg-power reference (Phase 3)
├── schemas/                  one JSON Schema per data file, plus records.schema.json
├── figures/                  start/end stick figures, SVG (one pair per exercise)
├── js/
│   ├── app.js                boot, router, screen switching
│   ├── engine/               PURE: no DOM, no storage, no Date.now()
│   │   ├── session.js        choose today's type, build the plan (FR-3)
│   │   ├── fit.js            equipment, environment and time fitting, swaps (FR-4, FR-14)
│   │   ├── readiness.js      green/amber/red (FR-2)            Phase 2
│   │   ├── progression.js    next targets (FR-9), substitution (FR-10)  Phase 2
│   │   ├── safety.js         hard rules: the final filter
│   │   ├── predicates.js     evaluator for rule conditions (§5.2)
│   │   ├── reasons.js        reason objects (NFR-8)
│   │   ├── power.js          sit-to-stand leg power (FR-12)     Phase 3
│   │   ├── trends.js         7-day averages, 90-day trends (FR-11) Phase 3
│   │   └── voice-parse.js    "ten reps, difficulty three" → numbers (FR-19) Phase 2
│   ├── data/
│   │   ├── db.js             IndexedDB wrapper
│   │   ├── records.js        create/update/delete with sync fields, HLC stamps
│   │   ├── seed.js           load data/*.json, validate, merge with user records
│   │   ├── validate.js       JSON Schema subset checker
│   │   ├── export.js         JSON, CSV, print (FR-17)
│   │   └── import.js         JSON restore, Workout log CSV (FR-16)
│   ├── ui/                   one module per screen: today, card, timer, summary,
│   │                          library, environments, settings, history, checkin, tests
│   ├── audio.js              beeps, speech synthesis, audio unlock (FR-7, FR-20)
│   ├── wakelock.js
│   ├── figure.js             renders figures/ poses to SVG
│   └── sync/                 Phase 4
│       ├── hlc.js            hybrid logical clock
│       ├── merge.js          pure merge rules (tested like WaterWise's sync-tests)
│       └── client.js         push/pull, sign-in handling
├── worker/                   Phase 4: Cloudflare Worker + D1
│   ├── worker.js  wrangler.toml  schema.sql  README.md
├── tools/                    Phase 4: weekly backup script and systemd timer for the desktop
├── tests/
│   ├── run.js  tests.html  tests.js  *.test.js
│   ├── fixtures/             SYNTHETIC data only (fake logs, fake CSV with the real headers)
│   └── private/              gitignored: tests on Rino's real baseline numbers (Q2)
├── private/                  gitignored: requirements copy, real CSV exports, notes
└── docs/
    ├── architecture.md  backlog.md  questions.md
    ├── rules.md              every rule and formula, ATBD-style (NFR-11; Phase 2–3)
    └── requirements.md       gitignored (Q2)
```

**Default:** data files are loaded with `fetch()` at boot and cached by the
service worker, not imported as JSON modules (support for those is uneven on
older iPads).

---

## 4. Data model

The requirements' eight record names are kept. Three records are added because
the rules and settings need them: **Activity** (logged walks, which the session
rules count), **Profile** (height, birth year, sex for norms, conditions,
units), and **Environment** (FR-14 makes it a first-class, editable thing).

### 4.1 Sync fields on every record (from day one)

Every stored record, including user edits of seed items, carries:

| Field | Type | Meaning |
|---|---|---|
| `id` | string | `crypto.randomUUID()`, or a stable slug for seed items (`ex.goblet-squat`) so every device agrees on it |
| `type` | string | record type: `exercise`, `session`, `setLog`, … |
| `createdAt` | string | ISO 8601 UTC |
| `updatedAt` | string | hybrid logical clock stamp `<13-digit ms>-<4-digit counter>-<deviceId>`; sorts as text, keeps increasing if the wall clock goes back (WaterWise design) |
| `deleted` | boolean | tombstone; records are never removed from storage, so a deletion syncs |
| `deviceId` | string | 128 random bits as hex, created once per install |
| `profileId` | string | owner profile (one per install in Phase 1; §4.5) |
| `v` | integer | record schema version, for migrations |

Rules for writes: every change goes through `records.js`, which sets
`updatedAt` and `deviceId`. Nothing calls IndexedDB directly. Phase 4 needs no
change to stored data: it only sends records whose `updatedAt` is newer than the
last push.

**Dates across time zones.** Delaware and Italy are 6 hours apart. Each
session, check-in, walk and measurement stores `at` (ISO UTC), `localDate`
(`YYYY-MM-DD` where it happened) and `tz` (`America/New_York`). Weekly patterns
and "first hour after waking" use local time.

### 4.2 Records

Fields beyond the requirements are marked *(added)*.

| Record | Key fields | Phase |
|---|---|---|
| **Exercise** | `name` (string key into i18n, or literal text for user-made ones), `sessionTags` [A, B, warmup, light, any], `pattern` (squat, hinge, lunge, push, pull, carry, core, balance, power, *mobility*), `muscles` [], `equipment` (requirement: list of equipment kinds), `kneeLoad`, `spineLoad` (none/low/medium/high), `tags` *(added: jump, pivot, twist, flexion, kneeDominant, hinge; read by the safety rules)*, `measure` (reps or seconds), `target` {sets, repsMin, repsMax or seconds, tempo, restSec}, `cues` [2–3], `safetyNote`, `pictures` {start, end}, `ladder` [ordered steps], `alternatives` [exercise ids], `bodyweightAlternative` *(added)* | 1 |
| **Equipment** | `name`, `environmentId`, `kind` (dumbbell, band, cord, mat, ball, chair, step, counter, dynamometer, scale, bodyweight), `resistance` {kind: weight, value, unit: lb/kg} or {kind: band, label, rangeLb: [min, max], order}, `pairOf` *(added: 2 × 15 lb)*, `available` | 1 |
| **Environment** *(added as a record)* | `name`, `homeItems` (chair, stairs, counter, assumed in any house), `isDefault` | 1 |
| **Session** | `localDate`, `type` (A, B, light), `checkInId`, `environmentId` *(added)*, `planned` [{exerciseId, order, pairId, equipmentId, target, reason}], `completed`, `startedAt`, `endedAt`, `durationMin`, `planRulesVersion` *(added)* | 1 |
| **Set log** | `sessionId`, `exerciseId`, `setNo`, `load` {value, unit} or band label, `equipmentId` (equipment variant), `reps` or `seconds`, `tempo`, `at` | 1 |
| **Exercise result** | `sessionId`, `exerciseId`, `difficulty` 1–5, `pain` (no, knee, back, other), `note` (dictated), `nextTarget` {…}, `rule` {ruleId, reason}. In Phase 1 `nextTarget` is "same as today" with reason `phase1.repeat` | 1 |
| **Check-in** | `at`, `sleep`, `energy`, `mood` (1–5), `soreness` {legsFront, legsBack, hips, back, shoulders, arms: none/light/strong}, `pain` {knee, back, other: 0–10}, `redFlags` [] *(added)*, `minutesAvailable`, `environmentId`, `hoursSinceWaking` (asked only if a hinge is planned), `skipped`, `readiness`, `reason` | 2 |
| **Activity** *(added)* | `kind` (walk), `localDate`, `distanceMi`, `durationMin`, `source` (manual; later Apple Health via Shortcut) | 2 |
| **Body measurement** | `at`, `weightKg`, `fatPct`, `musclePct`, `boneMassKg`, `waterPct`, `bmr`, `source` (manual or import) | 3 |
| **Test result** | `localDate`, `test` (sitToStand5, grip, singleLegStance, kneeExtension), `raw` {…}, `computed` {powerW, powerWkg, normBand}, `conditions` {chairHeightCm, bodyMassKg, heightM, device} | 3 |
| **Profile** *(added)* | `displayName`, `birthYear`, `sex` (for norms), `heightCm`, `conditions` [kneeProtection, backProtection] (switch hard-rule groups on; §5.4), `units` {load: lb, body: kg}, `language` | 1 |
| **Settings** *(added, device-local, not synced)* | sound/voice on, voice choice, last backup date, last environment, wake-lock preference | 1 |

### 4.3 What is derived and never stored

Weekly volume per muscle group, history charts, "what changed since last time",
7-day averages, whether this is a lighter week. They are computed from the
records, as in WaterWise, so correcting a set fixes them everywhere.

### 4.4 Seed data versus user data

- `data/*.json` holds the built-in library, environments, equipment, session
  templates and rules. They are public and non-personal, versioned with the code.
- When Rino edits a built-in exercise or environment in the app, a user record
  with the **same id** is stored in IndexedDB and wins. The Library shows
  "edited · reset to built-in". User-made items get UUIDs.
- When a code update changes a built-in item that Rino has also edited, his
  version is kept and the app notes once that a newer built-in version exists
  (WaterWise's "a note on Today says what moved").
- Deleting a built-in item stores a tombstone, so the seed doesn't bring it
  back (WaterWise's `removedSeedIds`).

### 4.5 Several users

**Default:** one profile per install. Anyone can open the public site, create a
profile on the settings page and train; their data stays on their own device.
Every record already carries `profileId`, so several profiles on one device, or
a family sharing a sync account, can be added later without migration. Sync
(Phase 4) is only for emails Rino allows in Cloudflare Access.

---

## 5. Rules engine

### 5.1 Shape

```
inputs (records + data files + today's date + environment)
   │
   ├─ readiness.js      check-in → green/amber/red + reason        (Phase 2)
   ├─ session.js        which type today, from the log              (Phase 1: plain A/B alternation)
   ├─ build             template → exercises → targets from the last result
   ├─ fit.js            environment equipment, time available, amber swaps
   ├─ safety.js         HARD RULES: final filter, cannot be bypassed
   └─ reasons.js        every step appends a reason
   ▼
plan {type, warmup[], exercises[{exerciseId, equipmentId, target, reason}], reasons[]}
```

After the session: `progression.js` reads the set logs and the result of each
exercise and writes `nextTarget` + `rule` into the Exercise result (Phase 2).

The engine functions take everything as arguments (`buildPlan({log, library,
rules, environment, today, checkIn})`) and return plain objects. No DOM, no
IndexedDB, no `Date.now()`. That makes the scripted acceptance tests for Phase 2
plain unit tests.

### 5.2 Rules as data (NFR-7)

`data/rules.json` holds parameters and ordered rule tables. Conditions use a
small fixed vocabulary that the engine evaluates. **No `eval`**, and no
expressions inside strings.

```json
{
  "version": "2026-12-17.1",
  "readiness": [
    { "id": "readiness.red.pain", "level": "red",
      "when": { "any": [ { "input": "pain.knee", "gte": 6 },
                         { "input": "pain.back", "gte": 6 },
                         { "input": "redFlags", "nonEmpty": true } ] },
      "effect": { "sessionType": "light", "advice": "doctorIfPersists" },
      "text": "reason.readiness.red.pain" }
  ],
  "progression": [
    { "id": "prog.easy.top", "when": { "all": [ { "result": "difficulty", "lte": 2 },
                                               { "sets": "allAtTop" } ] },
      "effect": { "ladderStep": 1 }, "text": "reason.prog.easyTop" }
  ],
  "hard": [
    { "id": "hard.knee.noJump", "group": "kneeProtection", "hard": true,
      "exclude": { "tagsAny": ["jump", "hop", "pivot"] } }
  ],
  "params": { "restSec": [60, 90], "lighterWeekEvery": 4, "noProgressWeeks": 4,
              "maxLadderStepsPerWeek": 1 }
}
```

The predicate vocabulary (`any`, `all`, `not`, `gte`, `lte`, `eq`, `in`,
`nonEmpty`, `tagsAny`, …) is defined in `schemas/rules.schema.json` and in
`js/engine/predicates.js`, and each one is unit-tested. A new kind of condition
needs code; new thresholds, new rows and new texts do not.

The app validates every data file against its schema at boot. If a file is
invalid (say Rino mistyped a bracket), the app keeps using the last valid copy it
cached, shows which file failed and why, and keeps working.

### 5.3 Schemas

One JSON Schema (draft 2020-12, a documented subset) per file:
`rules.schema.json`, `exercises.schema.json`, `sessions.schema.json`,
`environments.schema.json`, `equipment.schema.json`, `norms.schema.json`, and
`records.schema.json` for stored records and exports. Cross-references
(alternatives and ladder steps pointing to real ids, equipment to a real
environment) are checked by a test, since JSON Schema can't express them.

### 5.4 Hard safety rules

- They live in `rules.json` under `hard`, each `"hard": true`, grouped by
  condition (`kneeProtection`, `backProtection`) plus the groups that always
  apply (`loadCap`, `redFlag`, `noDiagnosis`).
- `safety.js` applies them **last**, after every other rule and every manual
  swap. Swap offers are filtered by them too.
- The schema **requires** the hard groups to be present, so an edit can't drop
  them by accident; `safety.js` also contains the same core exclusions as a
  code fallback.
- Groups are switched on by the profile's `conditions`. **Default for every new
  profile: both on.** They are prudent for anyone over 60, and this keeps any
  individual's conditions out of the public seed data.
- The "first hour after waking" rule asks for `hoursSinceWaking` at check-in
  only when the plan contains a hinge (Phase 2). In Phase 1, a hinge card shows
  the rule as a safety note.
- A red flag (from the check-in or from the "Stop: something's wrong" button on
  every card) ends the session and shows the doctor message. It is logged.

### 5.5 Reasons (NFR-8)

Every decision returns a reason object:

```json
{ "ruleId": "readiness.amber.pain", "rulesVersion": "2026-12-17.1",
  "textKey": "reason.readiness.amber.pain", "params": { "area": "knee", "value": 4 },
  "text": "Amber: knee pain 4/10" }
```

It is stored on the record it explains (Check-in `reason`, Session
`planned[].reason`, Exercise result `rule`). `text` is rendered at decision time
and frozen, so the history still reads correctly after rules or wording change.
`ruleId` + `params` keep it machine-readable for tests and for AgeWise later.

### 5.6 Defaults for open details

- **Default:** the week starts on Monday. A **lighter week** is the week that
  contains the first Monday of the month, so the monthly tests (reminded on that
  Monday, FR-12) always fall in it. Cycles are therefore 4 or 5 weeks, close to
  "every 4th week".
- **Default:** in Phase 1, today's type is the opposite of the last completed
  strength session (A after B). A missed session is therefore naturally the next
  one. Two strength days in a row are allowed with a warning line, never two in
  one day.
- **Default:** in Phase 1, targets are pre-filled from the last logged load and
  reps of that exercise, else from the library target.
- **Default:** "no step up in 4 weeks" counts calendar weeks with at least one
  session of that exercise.
- **Default:** "walk in the last 24 hours" means a logged walk of 4 miles or more
  whose end is within 24 h of the session start (threshold in `params`).

---

## 6. Environments and equipment (FR-14)

- `environments.json` seeds two: **Delaware basement** and **Italy**. An
  environment is a name plus the equipment that belongs to it. Bodyweight is
  implicit everywhere. `homeItems` (chair, stairs, counter) are assumed in any
  house, so Italy's bodyweight session can use a chair and stairs.
- `equipment.json` seeds the Delaware list: dumbbells 2 × 10, 2 × 15, 2 × 30 lb;
  loop bands light (14–25 lb) and strong (35–45 lb); 5 Synergee loop bands
  (1–5 dots); 5 cords 10–50 lb with handles and anchors on the columns; mat;
  65 cm stability ball; 18-inch chair; stair step; counter; grip dynamometer;
  luggage scale. Bands and cords carry an `order` so ladders can say "next band
  up". The list is non-personal and goes in the repo.
- Rino adds, renames and edits environments and their equipment in the app
  (user records, §4.4).
- Which environment: Phase 1 asks with one tap on Today (remembering the last
  one). From Phase 2 it's in the check-in.
- **Fitting:** for each planned exercise, `fit.js` checks that its equipment is
  in the environment. If not, it walks the exercise's `alternatives`, then its
  `bodyweightAlternative`, and picks the first that fits and passes the safety
  filter, with the reason "No cords in Italy: band-free alternative". Ladders are
  expressed in equipment *kinds and order*, so a ladder that runs out in Italy
  moves to tempo and sets instead.

---

## 7. Offline storage and sync

### 7.1 On the device (Phases 1–3)

- IndexedDB database `agestrong`, one object store per record type, keyed by
  `id`, with indexes on `localDate`, `sessionId`, `exerciseId` and `updatedAt`.
  A `meta` store holds `deviceId`, the clock and (Phase 4) the sync cursor.
- **Every set is written when it is tapped**, in its own transaction, before the
  UI moves on (NFR-2). An in-progress session survives the app being closed or
  killed and offers "Resume session" on the next opening.
- `navigator.storage.persist()` is requested on first use and after install; the
  result shows in Settings.
- The service worker caches the shell, `data/`, `i18n/` and `figures/`. The app
  never needs the network to train.
- Storage names are prefixed `agestrong-`, so nothing clashes if the app ever
  shares an origin.

### 7.2 Sync design (Phase 4, NFR-4)

```
iPhone / iPad / Mac (IndexedDB)  ──HTTPS──▶  agestrong.rinociardo.com/api/*  ──▶  Worker  ──▶  D1 "agestrong"
         offline first                       Cloudflare Access (only on /api/*)       separate from WaterWise's D1
```

- **Same origin.** The Worker answers `/api/*` on the app's own domain (a
  Worker route on the Pages domain), so the Access cookie is first-party and
  there is no CORS. The app shell stays outside Access, so the app opens
  offline and without signing in.
- **D1 table:** one generic table:
  `records(id TEXT PRIMARY KEY, type TEXT, profile_id TEXT, updated_at TEXT,
  deleted INTEGER, device_id TEXT, server_seq INTEGER, body TEXT)`, with an
  index on `server_seq`. `body` is the record's JSON. New record types and new
  fields need no schema change, and the body can be ciphertext if encryption is
  chosen. **Decided (Q5): no encryption before upload.**
- **Protocol:** one call, `POST /api/sync {cursor, changes: [records]}`. The
  Worker upserts each change only if its `updated_at` is greater than the stored
  one (last write wins; HLC stamps, so ties can't happen between devices), gives
  it the next `server_seq`, and replies with every record whose `server_seq` is
  greater than `cursor`, plus the new cursor. The client applies them with the
  same rule. The merge is idempotent, so retries are safe.
- **Append-only logs:** set logs, results, check-ins, activities, measurements
  and tests are created once. A correction updates the same record (wins by
  stamp), and a deletion sets `deleted`. Library, environments, equipment,
  profile: last write wins per record.
- **When:** on opening, after a session ends, when the device comes back online,
  and from "Sync now". Never during a set: a sync never delays logging.
- **Status:** "Synced 2 min ago" or "Not synced since Tuesday", in Settings and
  on the session summary.
- **Tombstones** are kept for good (a few KB a year).
- **Acceptance (Phase 4):** a set logged on the iPhone appears on the iPad
  within a minute. The iPad pulls every 30 s while the app is open and visible,
  and on focus.
- **Free tier:** a few hundred requests a day against 100,000. Data is a few MB a
  year against 5 GB.

### 7.3 Sign-in: Cloudflare Access

- An Access application covers `agestrong.rinociardo.com/api/*`. Policy: Rino's
  email(s). Login by one-time PIN to email (no other identity provider needed).
  Session duration: 1 month, the longest Access allows.
- The Worker also checks the `Cf-Access-Jwt-Assertion` header (team and audience)
  and refuses anything without it, so a misconfigured route fails closed.
- When a sync call gets a redirect or 401 (fetch with `redirect: 'manual'`), the
  app shows "Sign in to sync". Tapping it navigates the app window to
  `/api/login` (same origin, inside the app's scope). Access takes over and sends
  the user back to `/api/login`, which redirects to `/`. The sign-in is
  then stored in the app's own cookie jar.
- See §8.3 for the iPhone risk and the fallback.

### 7.4 Weekly backup to the desktop's backup disks

- **Pull, not push:** a Worker can't reach the desktop. A systemd user timer on
  the Linux desktop (`tools/agestrong-backup.timer`, Sundays) runs
  `tools/agestrong-backup.sh`, which:
  1. runs `wrangler d1 export agestrong --remote` to an SQL file;
  2. calls `GET /api/export` with a Cloudflare Access **service token** for a
     JSON export in the app's own import format;
  3. writes both to each backup disk path listed in
     `~/.config/agestrong/backup.conf`, as `agestrong-YYYY-MM-DD.{sql,json}`,
     keeping the last 26 weeks;
  4. logs the result and leaves a dated status file; the weekly report says
     when the last backup ran.
- The token and the API key live in `~/.config/agestrong/` (mode 600), never in
  the repo.
- If the disks aren't mounted, the script skips them and says so in the log.
- Restore: import the JSON in the app (to rebuild a device), or load the SQL into
  D1 (to rebuild the server).

### 7.5 Weekly report (FR-21)

A Worker cron trigger (Sunday evening, US Eastern) builds the one-screen summary
from D1 and sends it with Cloudflare's own Email Workers `send_email` binding
to Rino's verified address, so no third-party mail service sees the data. The
full summary is shown in the app (computed on the device). **Decided (Q6):**
the email leaves out pain and body data.

---

## 8. Risks and how they are handled

### 8.1 iOS can delete a web app's stored data

WebKit can delete script-written storage, including IndexedDB, of a site not
used for a while (the 7-day rule applies to Safari tabs; home-screen apps count
their own days of use), and under storage pressure. On iOS a Safari tab and the
home-screen app also have **separate storage**.

- **Install is part of setup:** in a Safari tab on iPhone or iPad, the app shows
  a banner "Add to Home Screen to keep your data", and the first-run screen
  explains it.
- `navigator.storage.persist()` requested; status in Settings.
- **Until sync exists (Phases 1–3):** the session summary has a one-tap **Save
  backup** (the share sheet with the JSON export; **Default:** save to "On My
  iPhone/iPad" or AirDrop to the Mac, not iCloud Drive, to respect NFR-3). Today
  shows a reminder when the last backup is older than 7 days (WaterWise: 14).
- **Wipe detection:** a small marker is also kept in the Cache Storage. If the
  database is empty but the marker says sessions existed, the app says "Your
  data on this device was cleared. Restore from backup" (Phase 4: "from the
  cloud") instead of starting fresh silently.
- **Phase 4:** the server copy plus the weekly disk backup make device loss a
  non-event.
- The Workout log spreadsheet stays in use until Phase 1 is accepted, as the
  requirements say.

### 8.2 Speech recognition in a home-screen web app on iPhone (FR-19)

`webkitSpeechRecognition` exists in Safari, but it has been unreliable or
missing in home-screen (standalone) mode. On iOS it also sends audio to Apple's
servers, which matters for NFR-3 (Q4).

- **One parser, two inputs.** `voice-parse.js` turns text ("ten reps, difficulty
  three", "12 and 3", "note: knee felt fine") into numbers. It doesn't care where
  the text came from, and it's unit-tested with many phrasings.
- **Input 1 (default fallback, always available):** a large text field. Rino
  taps the microphone key on the iOS keyboard and speaks, and the field fills.
- **Input 2 (if allowed and it works):** the Web Speech API, detected at runtime
  and checked with a real start/stop on first use. If it fails once, the app
  falls back to Input 1 for the rest of the session.
- Either way, the app shows what it understood ("10 reps · difficulty 3") and
  saves only after a tap.
- **Spike early in Phase 2:** a test page on the real iPhone and iPad, installed
  to the home screen, with Wi-Fi on and off.

### 8.3 Cloudflare Access in an installed iPhone web app

The risks: the Access login page is on another domain (the team's
`cloudflareaccess.com`), so the home-screen app may open it in an in-app
browser sheet, and the cookie it sets may not reach the app's own cookie jar.
The login might then loop, or the session might not last.

- **Access only on `/api/*`**, so the app always opens and trains, signed in or
  not. Sync failing never blocks a session.
- The login flow is a top-level navigation inside the app's scope (§7.3), not a
  popup or a fetch.
- **Spike first in Phase 4**, before any sync code: a one-page test Worker
  behind Access, installed on the iPhone, iPad and Mac. Check that the first login
  works, that it's still signed in after a day and after a week, and that it
  works after the iPhone restarts.
- **Fallback if the spike fails:** keep Access on `/api/pair` only. On a
  device where Access works (Safari on the Mac), "Pair a device" creates a
  per-device token, shown as a QR code. The iPhone app scans it and stores the
  token, and `/api/sync` checks the token in the Worker instead of Access.
  Tokens can be revoked one by one. This is WaterWise's pairing, with Access
  protecting the step that issues tokens.
- **Spike can move earlier:** it needs no app code, so it can run any time Rino
  likes (backlog P4-01).

### 8.4 Other platform risks

| Risk | Handling |
|---|---|
| **No vibration on iOS** (FR-7) | Sound + spoken announcement + full-screen colour flash at the end of a rest or hold. `navigator.vibrate` is used where it exists. |
| **Audio needs a tap to start on iOS; the silent switch mutes Web Audio** | The "Start session" tap unlocks audio. Use `navigator.audioSession.type = 'playback'` where available (iOS 17+) so beeps play with the switch on silent; Settings has a "Test sound" button. |
| **Screen sleeping** (FR-7) | Screen Wake Lock API, reliable in home-screen apps from iOS 18.4. Shows whether it's active; if unavailable, a one-line tip to set Auto-Lock to Never during training. |
| **Timers drift when the app is in the background** | Timers store their end time and recompute from the clock; returning to the app shows the right remaining time. |
| **Spoken cues (FR-20) offline** | `speechSynthesis` with an on-device voice works offline on iOS. Fallback to beeps. Muting is one tap on the card. |
| **Rules file edited badly** | Schema check at boot, last valid copy kept, error shown (§5.2). |
| **Health data leaking into the public repo** | `.gitignore` (personal folders, exports, CSV, requirements), synthetic fixtures, a `git status` check before every commit (CLAUDE.md). Optional later: a pre-commit hook that refuses `*.csv` and files containing known personal markers. |
| **Moving the site's address later strands data** | Final address from day one (decided, Q1). If it ever moves: a "moved" banner plus JSON export/import (the Trails procedure). |
| **Time zones while travelling** | `localDate` + `tz` on records (§4.1). |
| **Clock skew between devices** | HLC stamps (§4.1). |

---

## 9. Seed data plan (Phase 1, FR-16)

### 9.1 Sources (in `private/`, gitignored; received 17 Dec 2026)

1. **`training-plan.md`:** the Training Plan: warm-up (7 moves), Sessions A
   and B (21 exercises), with sets × reps, tempo, rest, cues, ladders and
   alternatives.
2. **`exercises.csv`:** the "Exercises" table of the Workout log spreadsheet:
   names and targets.
3. **`workout-log-header.csv`:** the Workout log's column headers, which the
   Phase 1 CSV export must match exactly.
4. **`figures/`:** reference PNGs of the stick figures (25 in total).
5. **The Workout log history (CSV, later):** imported once Phase 1 is accepted
   (P1-22). Personal: it stays in `private/`.
6. **Baseline tests:** entered in the app as Test results in Phase 3, never
   seeded from the repo.

### 9.2 Steps

1. (Done: the sources are in `private/`.)
2. I write a one-off converter, `tools/seed-from-csv.js`, which reads the CSV
   and produces a **draft** `data/exercises.json`: ids (slugs), names, session
   tags, targets.
3. I complete each entry by hand from the plan doc: pattern, muscles, equipment,
   knee and spine load, safety tags, 2–3 cues, ladder steps (in equipment order:
   for example 10 → 15 → 30 lb, then 4 s lowering, then a 4th set), alternatives,
   and a bodyweight alternative for every exercise, so Italy works.
4. `data/sessions.json` gets the order and pairing of warm-up, A and B from the
   plan, plus a **light** template (mobility and balance moves from the warm-up
   and the library, then "go for a walk").
5. Tests check the result: every exercise validates against its schema; every
   alternative, ladder step and equipment reference exists; no exercise in A or B
   breaks a hard rule; every exercise has a bodyweight route; A and B fit in 40
   minutes and drop accessories correctly at 20–30 minutes.
6. Rino reviews the generated library in the app's Library screen (it's easier
   than reading JSON) and corrects in the app or in chat.

The exercise **descriptions** in `exercises.json` are general training content
and fine in a public repo. Only logs and personal numbers are private.

### 9.3 Pictures

**Decided (Q3): drawn here as SVG** in the simple style of the reference PNGs
in `private/figures/`. There are 25 pictures for 28 moves (21 exercises + 7
warm-up moves), so some moves share a picture; the matching is done during
seeding. The reference PNGs stay private; only the SVGs drawn here are
committed.

How: a small pose format, one line per position: joint angles for a fixed
stick skeleton (head, trunk, upper arm, forearm, thigh, shin) plus props
(chair, dumbbell, band, step, wall). `js/figure.js` renders it as SVG in one
style: thick strokes, high contrast, props drawn simply. Each pose is one short
line of JSON, easy to correct ("bend the knee more"). I draw the first six
(squat to chair, split squat, row, press, hinge, plank), Rino checks the style
against the references, then I do the rest. Files: `figures/poses.json`, with
rendered `figures/<exercise-id>-start.svg` and `-end.svg`.

The card shows start and end side by side, and an exercise without pictures
shows its name and cues only (never an error).

## 10. Phase 1 implementation defaults (17 Dec 2026)

Small choices made while building Phase 1, as allowed by the brief. Each can be
changed on request.

- **Pictures:** poses are stored as polylines (points in a 120 × 108 box) in
  `data/poses.json` and drawn inline by `js/figure.js`, not as joint angles and not
  as separate SVG files. Weights and bands are separate layers, hidden when an
  exercise is done with bodyweight.
- **Equipment:** the cords are assumed to be 10, 20, 30, 40 and 50 lb. Correct
  them in Environments if they differ.
- **Italy (no equipment):** five alternatives with household loads were added for
  Rino to review: bag row, bag carry, wall slide, bottle press, single-leg bridge.
  "A filled bag" and "water bottles" are home items (assumed everywhere, like a
  chair or a wall), and the exercises that use them list them under `needs`
  (19 Dec 2026).
- **Per-side exercises** log one value meaning "each side". Holds on both sides log
  the lower of the two.
- **Rest times:** from the paper plan where given; otherwise 30 s for core and
  20 s for balance.
- **Alternation:** a session counts as done once it has at least one logged set,
  even if it ended early. A session with no sets is removed.
- **Pre-fill:** the value and load logged last time for that exercise **in the
  same environment**; otherwise the bottom of the target range and the start
  load. A bodyweight day in Italy never sets the loads in Delaware, and the other
  way round (checkpoint 1 review, 19 Dec 2026).
- **Logging:** "Done" logs a set in one tap. On the rating card, tapping a
  difficulty saves the result; pain (default "no pain") and the note are optional.
  Hold timers log automatically when they end. The rhythm player is optional.
- **Summary "last time":** the newest earlier session in the same environment,
  by the same engine rule as the pre-fill (`previousSets`), so the plan and the
  summary never disagree (19 Dec 2026).
- **Sound on iOS:** a tap replaces an audio context that is not running (iOS
  leaves it "interrupted" after the ring/silent switch); without a tap the app
  tries to resume it. The cue button shows the mode's name and plays a sample
  when switched (19 Dec 2026).
- **Printed sheet:** one A4 or Letter page. A finished session's sheet shows the
  load used and the difficulty, not the plan.
- **CSV export:** one row per exercise per session. "Load (lb)" is the weight of
  one dumbbell or cord. "Band / cord / variant" holds pair/single, the band or
  cord name, "Bodyweight", or "instead of …". Sets beyond the third, the unit
  for seconds and metres, and the note go in "Notes". File has a BOM and CRLF
  line ends so spreadsheet apps read it as UTF-8.
- **Ladder editing** in the library editor is left for Phase 2, when progression
  uses it.
- **Local test serving:** `npm run serve` binds 127.0.0.1:8080; `tailscale serve`
  publishes it over HTTPS on the tailnet only.
