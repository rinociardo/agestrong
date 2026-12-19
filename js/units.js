// units.js — loads and units (NFR-10). Stored values keep their own unit
// (dumbbells and cords in lb, as labelled); the setting only changes display.

export const LB_PER_KG = 2.20462;
export const lbToKg = lb => lb / LB_PER_KG;
const fmt1 = n => (Math.round(n * 10) / 10).toString();

/** Weight in the chosen unit: 30 → '30 lb' or '13.6 kg'. */
export function weight(lb, unit = 'lb') {
  return unit === 'kg' ? `${fmt1(lbToKg(lb))} kg` : `${fmt1(lb)} lb`;
}

/**
 * Human label for a load: '2 × 30 lb', 'Strong band (35–45 lb)', 'Cord 20 lb',
 * 'Bodyweight'. count: dumbbells held (1 or 2) for this exercise.
 */
export function loadLabel(load, equipmentById, { unit = 'lb', count = 1, t = k => k } = {}) {
  if (!load) return '';
  if (!load.equipmentId) return t('load.bodyweight');
  const e = equipmentById.get(load.equipmentId);
  if (!e) return t('load.unknown');
  const r = e.resistance || {};
  if (e.kind === 'dumbbell' && r.lb != null) return count === 2 ? `2 × ${weight(r.lb, unit)}` : weight(r.lb, unit);
  if (e.kind === 'cord' && r.lb != null) return `${t('kind.cord')} ${weight(r.lb, unit)}`;
  if (r.label) return e.kind === 'band' ? `${r.label} ${t('kind.band').toLowerCase()}` : `${t(`kind.${e.kind}`)} ${r.label}`;
  return e.name;
}

/** Numeric pounds of a load (one dumbbell or one cord), or null — the CSV "Load (lb)" column. */
export function loadLb(load, equipmentById) {
  if (!load || !load.equipmentId) return null;
  const e = equipmentById.get(load.equipmentId);
  return e && (e.kind === 'dumbbell' || e.kind === 'cord') && e.resistance?.lb != null ? e.resistance.lb : null;
}

/** Rank for comparing loads: bodyweight 0, then by kind order. */
export function loadRank(load, equipmentById) {
  if (!load || !load.equipmentId) return 0;
  const e = equipmentById.get(load.equipmentId);
  if (!e) return 0;
  return (e.resistance?.lb ?? 0) + (e.order ?? 0) / 100;
}
