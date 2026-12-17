# AgeStrong: questions that block a design decision

Opened 17 Dec 2026 (Phase 0). Only questions whose answer changes the design;
small details have a default in `docs/architecture.md` (marked **Default:**).
Answered questions stay here with the decision and its date.

---

## Open

None.

---

## Decided

### Q1. Which web address does Phase 1 use?

**Decided 17 Dec 2026: Cloudflare Pages at `agestrong.rinociardo.com` from day
one.** On-device data belongs to the web address, so moving later would strand
everything logged on the iPhone and iPad (Trails had to build an export/import
procedure for this). Same repo; a push to `main` publishes; no build.

### Q2. What personal information may go in the public repo?

**Decided 17 Dec 2026: personal data stays local; public files use generic
names.**

- `docs/requirements.md` stays local only (gitignored).
- No personal measurements or test results in any committed file. The
  leg-power formula is tested in public with a made-up worked example; the
  owner's real baseline runs as a test from `tests/private/` (gitignored).
- The hard safety rules are generic protection groups ("knee protection",
  "back protection"), on by default for every profile.

### Q3. Training Plan doc and Exercises table

**Answered 17 Dec 2026.** In `private/` (gitignored): `training-plan.md`,
`exercises.csv`, `workout-log-header.csv`, and `figures/` (reference PNGs).
21 session exercises + 7 warm-up moves; 25 pictures in total (so some moves
share a picture, to be matched during seeding). **The stick figures are drawn
here as SVG** in the simple style of the reference images (architecture §9.3,
route B).

### Q4. Voice recognition and Apple's servers

**Decided 17 Dec 2026: acceptable for voice input.** Both the browser's speech
recognition (where it works in the home-screen app) and keyboard dictation are
allowed. Nothing is stored at Apple by the app.

### Q5. Encrypt on the device before upload?

**Decided 17 Dec 2026: no encryption before upload.** The data stays in the
owner's own Cloudflare account behind Cloudflare Access (encrypted at rest by
Cloudflare). This keeps the weekly email and readable weekly backups possible.

### Q6. What does the weekly email contain?

**Decided 17 Dec 2026: no pain or body data in the email.** It carries sessions
done, what went up, what was swapped and next week's focus, and says "open the
app for the full report".
