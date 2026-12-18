// safety.js — the hard safety rules, applied LAST, after every other rule and
// every swap (architecture §5.4). Nothing overrides them.
//
// Groups are switched on by the profile's conditions; every new profile has
// both on. The exclusions also exist here in code, so a bad data edit cannot
// remove them.

export const HARD_GROUPS = {
  kneeProtection: { excludeTags: ['jump', 'hop', 'pivot'] },
  backProtection: { excludeTags: ['situp', 'crunch', 'toeTouch', 'twistLoaded', 'flexionLoaded'] },
};

export const DEFAULT_CONDITIONS = ['kneeProtection', 'backProtection'];

/** Red flags stop the session and send the user to the doctor. */
export const RED_FLAGS = ['swelling', 'locking', 'givingWay', 'painDownLeg', 'numbness', 'chestPain', 'dizziness'];

export function activeGroups(profile) {
  const c = profile?.conditions;
  return Array.isArray(c) ? c.filter(g => HARD_GROUPS[g]) : DEFAULT_CONDITIONS;
}

/** { ok: true } or { ok: false, ruleId, tag } */
export function check(exercise, profile) {
  for (const g of activeGroups(profile)) {
    for (const tag of HARD_GROUPS[g].excludeTags) {
      if ((exercise.tags || []).includes(tag)) return { ok: false, ruleId: `hard.${g}`, tag };
    }
  }
  return { ok: true };
}

export const isAllowed = (exercise, profile) => check(exercise, profile).ok;

/** Notes shown on a card, from the exercise's tags (hinge timing, knee depth). */
export function cardNotes(exercise, profile) {
  const groups = activeGroups(profile);
  const notes = [];
  if (groups.includes('backProtection') && (exercise.tags || []).includes('hinge')) notes.push('safety.hingeMorning');
  if (groups.includes('kneeProtection') && (exercise.tags || []).includes('kneeDominant')) notes.push('safety.kneeDepth');
  return notes;
}
