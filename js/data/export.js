// export.js — everything as JSON, the log as CSV matching the Workout log
// spreadsheet's columns, for FR-17. Pure functions; the UI saves the files.

import { SYNCED_TYPES } from './stores.js';
import { countsAsDone } from '../engine/session.js';
import { loadLb } from '../units.js';

export const CSV_HEADER = ['Date', 'Session', 'Exercise', 'Load (lb)', 'Band / cord / variant',
  'Set 1 (reps or s)', 'Set 2', 'Set 3', 'Difficulty (1–5)', 'Pain', 'Notes'];

/** Every synced record, tombstones included, so a restore is exact. */
export async function exportAll(records, { appVersion = '', now = new Date() } = {}) {
  const all = [];
  for (const type of SYNCED_TYPES) all.push(...await records.all(type, { includeDeleted: true }));
  return { app: 'agestrong', format: 1, exportedAt: now.toISOString(), deviceId: records.deviceId, appVersion, records: all };
}

export function csvCell(v) {
  if (v == null) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows) {
  return '\uFEFF' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const UNIT_NOTE = { seconds: '', reps: '', metres: 'm', steps: 'steps' };

/**
 * One row per exercise per session, oldest first (the spreadsheet's layout).
 * library: Map id → exercise; equipmentById: Map; results: exercise results.
 */
export function logRows({ sessions, setLogs, results, library, equipmentById, t = k => k }) {
  const setCount = {};
  for (const l of setLogs) if (!l.deleted) setCount[l.sessionId] = (setCount[l.sessionId] || 0) + 1;
  const rows = [CSV_HEADER];
  const done = sessions.filter(s => countsAsDone(s, setCount)).sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
  for (const s of done) {
    const logs = setLogs.filter(l => l.sessionId === s.id && !l.deleted);
    const order = [];
    for (const l of logs.sort((a, b) => (a.at < b.at ? -1 : 1))) if (!order.includes(l.exerciseId)) order.push(l.exerciseId);
    for (const exId of order) {
      const ex = library.get(exId);
      const sets = logs.filter(l => l.exerciseId === exId).sort((a, b) => a.setNo - b.setNo);
      const res = results.find(r => r.sessionId === s.id && r.exerciseId === exId && !r.deleted);
      const first = sets[0];
      const lb = loadLb(first.load, equipmentById);
      const variant = [];
      const eq = first.load?.equipmentId ? equipmentById.get(first.load.equipmentId) : null;
      if (eq && eq.kind !== 'dumbbell') variant.push(eq.name);
      if (eq && eq.kind === 'dumbbell') variant.push(first.load.count === 2 ? t('csv.pair') : t('csv.single'));
      if (first.load && !first.load.none && !first.load.equipmentId) variant.push(t('load.bodyweight'));
      for (const a of first.load?.also || []) { const e = equipmentById.get(a); if (e) variant.push(e.name); }
      const planned = (s.planned || []).find(p => p.exerciseId === exId);
      if (planned && planned.plannedId !== exId) variant.push(t('csv.insteadOf', { name: library.get(planned.plannedId)?.name || planned.plannedId }));
      const notes = [];
      const unit = UNIT_NOTE[first.measure];
      if (unit) notes.push(t('csv.unit', { unit }));
      for (const extra of sets.slice(3)) notes.push(t('csv.extraSet', { n: extra.setNo, value: extra.value }));
      if (res?.note) notes.push(res.note);
      if (s.status === 'stopped') notes.push(t('csv.stopped'));
      rows.push([
        s.localDate, s.sessionType, ex ? ex.name : exId, lb ?? '', variant.join('; '),
        sets[0]?.value ?? '', sets[1]?.value ?? '', sets[2]?.value ?? '',
        res?.difficulty ?? '', res && res.pain !== 'no' ? res.pain : '', notes.join(' · '),
      ]);
    }
  }
  return rows;
}
