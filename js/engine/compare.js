// compare.js — "what changed since last time" for the session summary (FR-8).
// Compares each exercise's sets today with the newest earlier session that has
// sets for the same exercise. Pure.

/** Total of the logged values (reps, seconds, metres or steps). */
const total = sets => sets.reduce((s, x) => s + x.value, 0);
const loadKey = l => (l ? `${l.equipmentId ?? 'bw'}` : 'none');

/**
 * rows(todaySets, previousByExercise, loadOrder)
 *  todaySets: Map exerciseId → [{setNo, value, load}]
 *  previousByExercise: Map exerciseId → [{setNo, value, load}] (may be missing)
 *  loadRank(load) → number, higher = heavier (to say 'up' or 'down' on a load change)
 * → [{ exerciseId, today, previous, change: 'new'|'up'|'down'|'same', what: 'load'|'volume'|null }]
 */
export function rows(todaySets, previousByExercise, loadRank = () => 0) {
  const out = [];
  for (const [exerciseId, today] of todaySets) {
    const prev = previousByExercise.get(exerciseId);
    if (!prev || !prev.length) { out.push({ exerciseId, today, previous: null, change: 'new', what: null }); continue; }
    const lt = loadRank(today[0].load), lp = loadRank(prev[0].load);
    if (loadKey(today[0].load) !== loadKey(prev[0].load) && lt !== lp) {
      out.push({ exerciseId, today, previous: prev, change: lt > lp ? 'up' : 'down', what: 'load' });
      continue;
    }
    const a = total(today), b = total(prev);
    out.push({ exerciseId, today, previous: prev, change: a > b ? 'up' : a < b ? 'down' : 'same', what: a === b ? null : 'volume' });
  }
  return out;
}
