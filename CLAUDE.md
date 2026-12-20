# AgeStrong: project brief for Claude Code

Keep this file current. When Rino adds, changes or drops a decision, update the
relevant section in the same session and date it.

## What AgeStrong is

A training app for Rino (the owner), aimed at anti-sarcopenia: it protects leg
power first, then strength in legs, hips, upper back, grip and core. On each
training day it says which exercises to do, with which equipment and what load,
explains *why*, and learns from what is logged. It replaces a paper plan
(warm-up, Sessions A and B) and a Workout log spreadsheet.

- **Platform:** an installable PWA. iPad first, then iPhone and Mac. Portrait,
  one hand, big touch targets (≥ 48 px), large high-contrast text for a basement.
- **Input:** taps, sliders and dictation. Rino is a slow typist, so never design
  a flow that needs typing.
- **Principle:** state computed facts and apply pre-set rules, and always show the
  reason. Never diagnose. Pain rules send the user to the doctor. Plans are built
  only from what has been logged, never from forecasts.
- **Other users:** a settings page lets anyone set up their own profile. Rino is
  the first user, but never hard-code him into code or seed data.

Full requirements are in `docs/requirements.md`. **That file is local only
(gitignored)** because it contains personal health details; see
`docs/questions.md` Q2. Design: `docs/architecture.md`. Work list:
`docs/backlog.md`.

## Current phase

**Phase 0: kickoff (17 Dec 2026), done.**

**Phase 1: in progress (started 17 Dec 2026).** Three checkpoints on the iPhone,
each approved by Rino before pushing: (1) app shell, library and environments;
(2) a full Session A offline; (3) Session B, export, import, print, then the
Cloudflare steps. Status per item in `docs/backlog.md`. All three checkpoints
passed (checkpoint 3 on 20 Dec 2026), and the app is live at
`https://agestrong.rinociardo.com` (20 Dec 2026). The Tailscale copy's data was
throwaway; the P1-21 acceptance run uses the new address. Phase 1 defaults: `docs/architecture.md` §10.

Decisions of 17 Dec 2026: hosting on Cloudflare at
`agestrong.rinociardo.com` from day one (20 Dec 2026: as a Worker serving static
assets, `wrangler.jsonc` + `.assetsignore`, because Cloudflare's GitHub flow now
creates Workers, not Pages); personal data local only, generic
safety names in public files; stick figures drawn here as SVG; Apple speech
recognition acceptable; no encryption before upload; no pain or body data in
the weekly email.

Phases (each usable on its own; Rino accepts each before the next starts):
1. Train from the app (replaces paper)
2. It decides (check-in, readiness, progression, substitution, voice)
3. Body data and monthly tests
4. Everywhere (sync, custom domain, Italian, weekly report)

## How we work

1. Rino discusses and decides in chat (claude.ai).
2. Claude Code implements here, in `~/Projects/agestrong` on the Linux desktop.
3. Rino tests locally (`npm run serve`, then the iPad or iPhone on the LAN, or the
   deployed preview).
4. When Rino is satisfied, we commit and push. **Never commit or push without
   Rino's go-ahead.**
5. Rino is not fluent in git: before each git command, explain in one plain
   sentence what it does.
6. Work through a phase on your own. Stop only for material questions; for small
   details pick a sensible default and note it in `docs/architecture.md`.
7. Tests come first for the rules engine, progression and formulas.
8. At each checkpoint, write `private/reports/checkpoint-N.md` (gitignored), so
   Rino can ask for "review checkpoint N" in chat without copying and pasting.
   It covers: what was built, test results, the commits since the last
   checkpoint, deviations and defaults chosen, and what Rino must check on the
   phone. Reviews come back in `private/reviews/`.

## Hard safety rules (never overridden by any other rule, setting or edit)

These live in `data/rules.json` with `"hard": true`. The engine also applies them
as a **final filter in code**, and the rules schema refuses a rules file that
drops them.

- **Knee protection:** no jumping, hopping or pivoting exercises; knee-dominant
  exercises only to pain-free depth.
- **Lower-back protection:** no sit-ups, crunches, loaded twisting or loaded
  spinal flexion; no hinge exercises in the first hour after waking.
- **Load:** at most one ladder step up per exercise per week.
- **Red flags** (swelling, locking, giving way, pain down a leg, numbness, chest
  pain, dizziness) stop the session and show a message to stop and contact the
  doctor.
- **No diagnosis:** the app shows rules and numbers, never a diagnosis.

## Health data never goes in the repo

The GitHub repo (`rinociardo/agestrong`) is **public**.

- No real logs, check-ins, body measurements, test results, exports or backups in
  any committed file, including test fixtures and docs. Fixtures are synthetic.
- Personal material stays in `private/` and `tests/private/` (both gitignored).
- Health data leaves the device only for Rino's own Cloudflare account (Phase 4
  sync), never for any other service, analytics or CDN.
- No secrets in files: Cloudflare tokens go through `wrangler secret put` or
  `~/.config`, never into the repo.
- Before every commit, check `git status` for anything personal.

## Stack (follows WaterWise; see docs/architecture.md for the reasons it differs)

- Plain HTML, CSS and ES modules. **No build step, no runtime dependencies.**
- Rules, exercise library, environments, equipment and session templates are
  JSON files in `data/`, each with a JSON Schema in `schemas/`.
- The engine (`js/engine/`) is pure: no DOM, no storage, no clock (dates are
  passed in). Every decision returns a reason object.
- Storage: IndexedDB, local-first. Every record has `id`, `createdAt`,
  `updatedAt`, `deleted` (sync-ready from day one).
- All UI text comes from `i18n/en.json` (Italian added in Phase 4).
- Service worker: cache-first app shell with an "update ready" banner that is
  never shown during a session. **Bump `CACHE` in `sw.js` on every release.**
- Tests: `npm test` (`node tests/run.js`), or open `tests/tests.html`.
- Local server: `npm run serve` (`python3 -m http.server 8080`).

## Reference projects (read-only, never change them)

- `~/Projects/waterwise`: the template (stack, PWA, tests, the ATBD habit, v2 sync
  plan in `docs/V2-PLAN.md`).
- `~/Projects/Trails`: Cloudflare Pages hosting, the move away from GitHub Pages,
  the `relay/` Worker pattern, and the iPhone PWA limits it found.
