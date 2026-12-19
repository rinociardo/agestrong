// session.js — today's session (FR-3, Phase 1 part): plain A/B alternation,
// the plan built from the template, fitted to the environment, with targets
// pre-filled from the last time; and the step-by-step order of a session.
// Pure: everything comes in as arguments, including today's date.

import { reason } from './reasons.js';
import { fitExercise, context } from './fit.js';
import { isAllowed } from './safety.js';
import { label as tempoLabel } from './tempo.js';

/** Sessions that count as having happened: completed, or ended/stopped with at least one set. */
export function countsAsDone(s, setCountBySession = {}) {
  if (s.deleted) return false;
  if (s.status === 'completed') return true;
  return (s.status === 'ended' || s.status === 'stopped') && (setCountBySession[s.id] || 0) > 0;
}

/**
 * Which session today. Default (architecture §5.6): the opposite of the last
 * strength session that counts as done, so a missed session simply comes next.
 * → { type: 'A'|'B', reason }
 */
export function nextSessionType(sessions, setCountBySession, t) {
  const done = sessions
    .filter(s => (s.sessionType === 'A' || s.sessionType === 'B') && countsAsDone(s, setCountBySession))
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const last = done[0];
  if (!last) return { type: 'A', reason: reason('session.first', {}, t) };
  const type = last.sessionType === 'A' ? 'B' : 'A';
  return { type, last, reason: reason('session.alternate', { type, lastType: last.sessionType, lastDate: last.localDate }, t) };
}

/**
 * Can a new session start today? Never two in one day (Rules).
 * → { ok, inProgress?, doneToday?, reason? }
 */
export function todayStatus(sessions, localDate, setCountBySession, t) {
  const live = sessions.filter(s => !s.deleted);
  const inProgress = live.find(s => s.status === 'inProgress');
  if (inProgress) return { ok: false, inProgress };
  const doneToday = live.find(s => s.localDate === localDate && countsAsDone(s, setCountBySession));
  if (doneToday) return { ok: false, doneToday, reason: reason('session.oneADay', {}, t) };
  return { ok: true };
}

/** Warning line when yesterday was also a strength day (allowed, Rules). */
export function backToBack(sessions, localDate, setCountBySession) {
  const y = new Date(`${localDate}T12:00:00Z`); y.setUTCDate(y.getUTCDate() - 1);
  const yISO = y.toISOString().slice(0, 10);
  return sessions.some(s => s.localDate === yISO && (s.sessionType === 'A' || s.sessionType === 'B') && countsAsDone(s, setCountBySession));
}

/**
 * The last values logged for each exercise, per set number, from the newest
 * session that has sets for it.  setLogs: all (non-deleted) set logs;
 * sessionsById: to order by start time.  envId: only sessions in that
 * environment count, so a bodyweight day in one place never sets the loads
 * in another (checkpoint 1 review, item 1).
 * → Map exerciseId → { sessionId, sets: Map setNo → {value, load} }
 */
export function lastByExercise(setLogs, sessionsById, { excludeSessionId = null, envId = null } = {}) {
  const bySession = new Map();
  for (const l of setLogs) {
    if (l.deleted || l.sessionId === excludeSessionId) continue;
    const s = sessionsById.get(l.sessionId);
    if (!s || s.deleted) continue;
    if (envId !== null && s.environmentId !== envId) continue;
    const key = `${l.exerciseId}|${l.sessionId}`;
    if (!bySession.has(key)) bySession.set(key, { exerciseId: l.exerciseId, sessionId: l.sessionId, startedAt: s.startedAt, sets: new Map() });
    bySession.get(key).sets.set(l.setNo, { setNo: l.setNo, value: l.value, load: l.load, measure: l.measure });
  }
  const out = new Map();
  for (const e of bySession.values()) {
    const cur = out.get(e.exerciseId);
    if (!cur || e.startedAt > cur.startedAt) out.set(e.exerciseId, e);
  }
  return out;
}

/**
 * The sets to compare a session with, for the summary (FR-8): for each
 * exercise, the newest EARLIER session in the SAME environment that has sets
 * for it. Same rule as the pre-fill, so plan and summary never disagree
 * (checkpoint 2 review, items 1 and 2: deleted sessions never count).
 * → Map exerciseId → [{setNo, value, load, measure}] sorted by setNo
 */
export function previousSets(session, sessions, setLogs) {
  const earlier = new Map(sessions
    .filter(x => !x.deleted && x.id !== session.id && x.startedAt < session.startedAt)
    .map(x => [x.id, x]));
  const last = lastByExercise(setLogs, earlier, { envId: session.environmentId ?? null, excludeSessionId: session.id });
  const out = new Map();
  for (const [exId, e] of last) out.set(exId, [...e.sets.values()].sort((a, b) => a.setNo - b.setNo));
  return out;
}

function prefill(ex, fitted, last) {
  const tg = ex.target;
  const prev = last.get(ex.id);
  const firstPrev = prev ? prev.sets.get(1) || [...prev.sets.values()][0] : null;
  const value = firstPrev ? firstPrev.value : tg.min;
  let load = fitted.load;
  if (firstPrev && fitted.load && !fitted.bodyweight) {
    // keep last time's load if that item still exists here (or was bodyweight)
    const prevId = firstPrev.load?.equipmentId ?? null;
    if (prevId === null || fitted.availableIds?.has(prevId)) load = { ...fitted.load, equipmentId: prevId };
  }
  return { value, load, fromLast: !!firstPrev };
}

/**
 * buildPlan → { sessionType, name, warmup: [planned], items: [planned], skipped: [planned] }
 * planned = { exerciseId, plannedId, block, blockIndex, blockLabel, restSec,
 *             target: {sets, measure, min, max, perSide, holdSec, value},
 *             load: {equipmentId, also}|null, bodyweight, tempo, reason }
 */
export function buildPlan({ type, templates, library, envId, equipment, homeItems, profile, setLogs = [], sessionsById = new Map(), t }) {
  const tpl = templates.templates[type];
  if (!tpl) throw new Error(`no template ${type}`);
  const ctx = context({ envId, equipment, homeItems, library, profile, t });
  const idsHere = new Set(equipment.filter(e => e.environmentId === envId && e.available !== false).map(e => e.id));
  const last = lastByExercise(setLogs, sessionsById, { envId });

  const plan1 = (exId, block, blockIndex, blockLabel, restSec) => {
    const ex = library.get(exId);
    if (!ex) return { exerciseId: exId, plannedId: exId, missing: true, block, blockIndex, reason: reason('plan.missing', { id: exId }, t) };
    const f = fitExercise(ex, ctx);
    if (f.none) return { exerciseId: ex.id, plannedId: ex.id, none: true, block, blockIndex, blockLabel, reason: f.reason };
    const use = f.exercise;
    const p = prefill(use, { ...f, availableIds: idsHere }, last);
    return {
      exerciseId: use.id,
      plannedId: ex.id,
      block, blockIndex, blockLabel, restSec,
      target: { sets: use.target.sets, measure: use.target.measure, min: use.target.min, max: use.target.max, perSide: !!use.target.perSide, holdSec: use.target.holdSec ?? null, value: p.value },
      load: p.load,
      bodyweight: f.bodyweight,
      tempo: tempoLabel(use.tempo),
      reason: f.reason || (p.fromLast ? reason('plan.lastTime', {}, t) : reason('plan.fromPlan', {}, t)),
    };
  };

  const warmup = templates.warmup.items.map((id, i) => plan1(id, 'warmup', -1, 'Warm-up', 0)).filter(p => !p.none && !p.missing);
  const items = [];
  const skipped = [];
  tpl.blocks.forEach((b, bi) => {
    for (const id of b.items) {
      const p = plan1(id, b.block, bi, b.label || b.block, b.restSec);
      if (p.none || p.missing) skipped.push(p); else items.push(p);
    }
  });
  // final safety filter: nothing that breaks a hard rule, whatever happened above
  const safe = items.filter(p => isAllowed(library.get(p.exerciseId), profile));
  for (const p of items) if (!safe.includes(p)) skipped.push({ ...p, reason: reason('hard.excluded', { name: library.get(p.exerciseId).name }, t) });
  return { sessionType: type, name: tpl.name, warmup, items: safe, skipped };
}

/**
 * The order of a session, step by step. Within a block, exercises take turns
 * round by round (1a, 1b, rest, 1a, 1b, rest…), each for its own number of
 * sets. A 'rate' step follows each exercise's last set; a rest follows each
 * round except the very last.
 * step = { kind: 'warmup', index } | { kind: 'set', item, setNo } |
 *        { kind: 'rest', sec, after: {item, setNo} } | { kind: 'rate', item }
 */
export function steps(planned) {
  const out = [];
  (planned.warmup || []).forEach((w, i) => out.push({ kind: 'warmup', index: i }));
  const items = planned.items;
  const blocks = [...new Set(items.map(p => p.blockIndex))];
  blocks.forEach((bi, k) => {
    const idx = items.map((p, i) => (p.blockIndex === bi ? i : -1)).filter(i => i >= 0);
    const rounds = Math.max(...idx.map(i => items[i].target.sets));
    for (let r = 1; r <= rounds; r++) {
      let lastSet = null;
      for (const i of idx) {
        if (r > items[i].target.sets) continue;
        out.push({ kind: 'set', item: i, setNo: r });
        lastSet = { item: i, setNo: r };
        if (r === items[i].target.sets) out.push({ kind: 'rate', item: i });
      }
      const isVeryLast = k === blocks.length - 1 && r === rounds;
      if (!isVeryLast && lastSet) out.push({ kind: 'rest', sec: items[idx[0]].restSec || 0, after: lastSet });
    }
  });
  return out.filter(s => s.kind !== 'rest' || s.sec > 0);
}

/**
 * Where to resume: the first step not yet done (rests are never "done": they
 * are shown only while moving forward, and skipped on resume).
 * done = { warmup: Set(index), sets: Set('item|setNo'), rated: Set(item) }
 */
export function cursor(stepList, done) {
  for (let i = 0; i < stepList.length; i++) {
    const s = stepList[i];
    if (s.kind === 'warmup' && !done.warmup.has(s.index)) return i;
    if (s.kind === 'set' && !done.sets.has(`${s.item}|${s.setNo}`)) return i;
    if (s.kind === 'rate' && !done.rated.has(s.item)) return i;
  }
  return stepList.length;
}
