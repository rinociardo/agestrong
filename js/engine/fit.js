// fit.js — fits an exercise to the current environment (FR-14, architecture §6).
// Order: the exercise itself with its load → the same move at bodyweight (if the
// exercise allows it) → its alternatives, first that fits and passes safety.

import { reason } from './reasons.js';
import { isAllowed } from './safety.js';

/** Kinds of equipment available in an environment, home items included. */
export function availableKinds(envId, equipment, homeItems = []) {
  const kinds = new Set(homeItems);
  for (const e of equipment) if (e.environmentId === envId && e.available !== false) kinds.add(e.kind);
  return kinds;
}

/** Items of one kind in an environment, easiest first. */
export function itemsOfKind(kind, envId, equipment) {
  return equipment
    .filter(e => e.environmentId === envId && e.kind === kind && e.available !== false)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** Every load choice for an exercise here, easiest first (bodyweight first if allowed). */
export function loadChoices(ex, envId, equipment) {
  if (!ex.load) return [];
  const out = [];
  if (ex.load.bodyweightOk || ex.load.start === null) out.push(null);
  for (const k of ex.load.kinds) out.push(...itemsOfKind(k, envId, equipment));
  return out;
}

const missingNeeds = (ex, kinds) => (ex.needs || []).filter(n => !kinds.has(n));

/**
 * Try the exercise alone (no alternatives).
 * → { exercise, load: {equipmentId|null, also:[]}, bodyweight, reason|null } or null
 */
function fitSelf(ex, ctx) {
  const { kinds, envId, equipment, t } = ctx;
  if (missingNeeds(ex, kinds).length) return null;
  if (!ex.load) return { exercise: ex, load: null, bodyweight: false, reason: null };

  const also = (ex.load.also || []).filter(id => equipment.some(e => e.id === id && e.environmentId === envId && e.available !== false));
  if (ex.load.start === null) return { exercise: ex, load: { equipmentId: null, also }, bodyweight: false, reason: null };

  const here = ex.load.kinds.flatMap(k => itemsOfKind(k, envId, equipment));
  if (here.length) {
    const start = here.find(e => e.id === ex.load.start) || here[0];
    const r = start.id === ex.load.start ? null : reason('fit.otherLoad', { item: start.name }, t);
    return { exercise: ex, load: { equipmentId: start.id, also }, bodyweight: false, reason: r };
  }
  if (ex.load.bodyweightOk) {
    return {
      exercise: ex, load: { equipmentId: null, also }, bodyweight: true,
      reason: ex.load.bodyweightNote ? reason('fit.bodyweightNote', { note: ex.load.bodyweightNote }, t) : reason('fit.bodyweight', {}, t),
    };
  }
  return null;
}

/** Fit with alternatives. → fitted object (see fitSelf) or { none: true, reason }. */
export function fitExercise(ex, ctx) {
  const { library, profile, t } = ctx;
  const self = isAllowed(ex, profile) ? fitSelf(ex, ctx) : null;
  if (self) return self;
  for (const altId of ex.alternatives || []) {
    const alt = library.get(altId);
    if (!alt || !isAllowed(alt, profile)) continue;
    const f = fitSelf(alt, ctx);
    if (f) {
      const missing = [...missingNeeds(ex, ctx.kinds), ...(ex.load ? [] : [])];
      return { ...f, swappedFrom: ex.id, reason: reason('fit.swapped', { from: ex.name, to: alt.name, missing: missing.join(', ') }, t) };
    }
  }
  return { none: true, exercise: ex, reason: reason('fit.none', { name: ex.name }, t) };
}

export function context({ envId, equipment, homeItems, library, profile, t }) {
  return { envId, equipment, kinds: availableKinds(envId, equipment, homeItems), library, profile, t };
}
