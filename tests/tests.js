// tests.js — unit tests for the engine, storage, data files and export.
// Run headless with `npm test` (tests/run.js) or open tests/tests.html.
// All values are made up: no personal data in tests (CLAUDE.md).

import { makeClock, tick, observe, parse, stampDevice } from '../js/sync/hlc.js';
import { validate } from '../js/data/validate.js';
import { openMemDb } from '../js/data/memdb.js';
import { openRecords } from '../js/data/records.js';
import { checkFile, checkRefs, overlay, loadSeed } from '../js/data/seed.js';
import { isAllowed, check as safetyCheck, cardNotes } from '../js/engine/safety.js';
import { context, fitExercise, loadChoices } from '../js/engine/fit.js';
import { nextSessionType, todayStatus, buildPlan, steps, cursor, lastByExercise, countsAsDone, backToBack, previousSets } from '../js/engine/session.js';
import { cues, holdCues, label as tempoLabel } from '../js/engine/tempo.js';
import { rows as compareRows } from '../js/engine/compare.js';
import { exportAll, logRows, toCsv, CSV_HEADER, csvCell } from '../js/data/export.js';
import { checkExport, applyImport } from '../js/data/import.js';
import { render as renderFig } from '../js/figure.js';
import { loadLabel, loadLb, weight } from '../js/units.js';
import { setStrings, t, has } from '../js/i18n.js';

const results = [];
async function check(name, fn) {
  try { await fn(); results.push({ name, ok: true }); }
  catch (e) { results.push({ name, ok: false, msg: e.message }); }
}
function eq(a, b, msg = '') { if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }
function ok(c, msg) { if (!c) throw new Error(msg || 'assertion failed'); }
function deq(a, b, msg = '') { eq(JSON.stringify(a), JSON.stringify(b), msg); }

const DEV = 'a'.repeat(32);
const FILES = ['exercises', 'sessions', 'environments', 'equipment', 'poses'];

/** loadJson(path relative to the project root) → parsed JSON */
export async function summary(loadJson, extra = []) {
  results.length = 0;
  const data = {}, schemas = {};
  for (const f of FILES) { data[f] = await loadJson(`data/${f}.json`); schemas[f] = await loadJson(`schemas/${f}.schema.json`); }
  const recordsSchema = await loadJson('schemas/records.schema.json');
  setStrings(await loadJson('i18n/en.json'));

  const library = new Map(data.exercises.items.map(e => [e.id, e]));
  const equipment = data.equipment.items;
  const equipmentById = new Map(equipment.map(e => [e.id, e]));
  const homeItems = data.environments.homeItems;
  const profile = { conditions: ['kneeProtection', 'backProtection'] };
  const planFor = (type, envId, extraArgs = {}) => buildPlan({ type, templates: data.sessions, library, envId, equipment, homeItems, profile, t, ...extraArgs });

  // ------------------------------------------------------------ clocks
  await check('HLC stamps strictly increase', () => {
    const c = makeClock(DEV); const a = tick(c, 1000), b = tick(c, 1000), d = tick(c, 2000);
    ok(a < b && b < d, `${a} ${b} ${d}`);
  });
  await check('HLC keeps increasing when the wall clock goes back', () => {
    const c = makeClock(DEV); const a = tick(c, 5000); const b = tick(c, 1000);
    ok(b > a, `${b} should be > ${a}`);
  });
  await check('HLC observe moves past a remote stamp; device suffix parsed', () => {
    const c = makeClock(DEV); const other = makeClock('b'.repeat(32));
    const r = tick(other, 9000); observe(c, r); const mine = tick(c, 1000);
    ok(mine > r.replace('b'.repeat(32), DEV.replace(/a/g, '0')), 'after remote');
    eq(stampDevice(mine), DEV); eq(parse(mine).ms >= 9000, true);
  });

  // ------------------------------------------------------------ data files
  for (const f of FILES) await check(`data/${f}.json matches its schema`, () => { const r = checkFile(f, data[f], schemas[f]); ok(r.ok, r.errors.join('; ')); });
  await check('data cross-references all resolve', () => { const e = checkRefs(data); ok(e.length === 0, e.join('; ')); });
  await check('library: 7 warm-up moves, 10 in A, 11 in B', () => {
    const n = tag => data.exercises.items.filter(e => e.sessionTags.includes(tag)).length;
    eq(n('warmup'), 7, 'warm-up'); eq(n('A'), 10, 'A'); eq(n('B'), 11, 'B');
  });
  await check('25 pictures: every A and B exercise and 4 warm-up moves have their own figure', () => {
    eq(Object.keys(data.poses.poses).length, 25);
    for (const e of data.exercises.items.filter(x => x.sessionTags.includes('A') || x.sessionTags.includes('B'))) ok(e.pictures?.pose, `${e.id} has no picture`);
  });
  await check('every pose renders as SVG with a head', () => {
    for (const [id, p] of Object.entries(data.poses.poses)) for (const fig of [p.start, p.end]) {
      const s = renderFig(fig); ok(s.startsWith('<svg') && s.includes('<circle'), id);
    }
  });
  await check('figure hides weights and bands for bodyweight', () => {
    const fig = data.poses.poses['split-squat'].start;
    ok(renderFig(fig).includes('class="load"'), 'weights shown');
    ok(!renderFig(fig, { hideLoad: true }).includes('class="load"'), 'weights hidden');
  });
  await check('schema checker rejects broken files with a readable message', () => {
    const bad = JSON.parse(JSON.stringify(data.exercises)); bad.items[0].kneeLoad = 'extreme'; delete bad.items[1].target;
    const errs = validate(schemas.exercises, bad);
    ok(errs.some(e => e.path.includes('kneeLoad')), 'kneeLoad'); ok(errs.some(e => e.message.includes('target')), 'target');
  });
  await check('schema checker refuses unknown keywords', () => {
    let threw = false; try { validate({ type: 'string', format: 'email' }, 'x'); } catch { threw = true; }
    ok(threw);
  });
  await check('a broken data file falls back to the last valid copy', async () => {
    const backend = openMemDb();
    const good = p => Promise.resolve(p.startsWith('data/') ? data[p.slice(5, -5)] : schemas[p.slice(8).replace('.schema.json', '')]);
    await loadSeed({ fetchJson: good, backend });
    const broken = p => (p === 'data/exercises.json' ? Promise.resolve({ version: 'x', items: 'oops' }) : good(p));
    const r = await loadSeed({ fetchJson: broken, backend });
    deq(r.fallbacks, ['exercises']); ok(r.errors.length >= 1); eq(r.data.exercises.items.length, data.exercises.items.length);
  });

  // ------------------------------------------------------------ records
  await check('records: create sets every sync field', async () => {
    const r = await openRecords(openMemDb(), { now: () => 1_700_000_000_000 });
    const s = await r.create('session', { localDate: '2030-01-07' });
    for (const f of ['id', 'type', 'createdAt', 'updatedAt', 'deleted', 'deviceId', 'profileId', 'v']) ok(f in s, f);
    eq(s.deleted, false); eq(s.type, 'session'); ok(/^\d{13}-\d{4}-[0-9a-f]{32}$/.test(s.updatedAt));
  });
  await check('records: update restamps; delete is a tombstone', async () => {
    const r = await openRecords(openMemDb());
    const s = await r.create('setLog', { sessionId: 'x', value: 8 });
    const u = await r.update(s, { value: 9 }); ok(u.updatedAt > s.updatedAt);
    await r.remove(u);
    eq(await r.get('setLog', s.id), undefined, 'hidden');
    eq((await r.get('setLog', s.id, { includeDeleted: true })).deleted, true, 'kept as tombstone');
  });
  await check('records: sync fields cannot be set by callers', async () => {
    const r = await openRecords(openMemDb());
    let threw = false; try { await r.create('session', { updatedAt: 'x' }); } catch { threw = true; }
    ok(threw);
  });
  await check('records: the clock survives a restart even if the wall clock went back', async () => {
    const b = openMemDb();
    const r1 = await openRecords(b, { now: () => 5_000_000 }); const a = await r1.create('session', {});
    const r2 = await openRecords(b, { now: () => 1_000 }); const c = await r2.create('session', {});
    ok(c.updatedAt > a.updatedAt);
  });
  await check('seed overlay: edits win, tombstones hide, custom items appear', () => {
    const seed = [{ id: 'ex.a', name: 'A' }, { id: 'ex.b', name: 'B' }];
    const user = [{ id: 'ex.a', name: 'A2', deleted: false }, { id: 'ex.b', deleted: true }, { id: 'ex.c', name: 'C', deleted: false }];
    const o = overlay(seed, user);
    deq(o.map(x => [x.id, x.name, x._origin]), [['ex.a', 'A2', 'edited'], ['ex.c', 'C', 'custom']]);
  });

  // ------------------------------------------------------------ safety
  await check('hard rules: jumping, hopping, pivoting, sit-ups, crunches, loaded twisting never allowed', () => {
    for (const tag of ['jump', 'hop', 'pivot', 'situp', 'crunch', 'twistLoaded', 'flexionLoaded']) ok(!isAllowed({ tags: [tag] }, profile), tag);
    ok(isAllowed({ tags: ['curlUp', 'hinge'] }, profile));
  });
  await check('hard rules are on for a profile with no settings', () => { ok(!isAllowed({ tags: ['jump'] }, {}), 'default on'); });
  await check('no exercise in the library breaks a hard rule', () => {
    for (const e of data.exercises.items) ok(safetyCheck(e, profile).ok, e.id);
  });
  await check('a forbidden exercise is never planned, even if a template names it', () => {
    const lib2 = new Map(library); lib2.set('ex.split-squat', { ...library.get('ex.split-squat'), tags: ['jump'], alternatives: [] });
    const plan = buildPlan({ type: 'A', templates: data.sessions, library: lib2, envId: 'env.delaware', equipment, homeItems, profile, t });
    ok(!plan.items.some(p => p.exerciseId === 'ex.split-squat'), 'excluded'); ok(plan.skipped.some(p => p.exerciseId === 'ex.split-squat'), 'listed as skipped');
  });
  await check('hinge cards carry the morning note; knee-dominant cards the depth note', () => {
    ok(cardNotes(library.get('ex.romanian-deadlift'), profile).includes('safety.hingeMorning'));
    ok(cardNotes(library.get('ex.goblet-box-squat'), profile).includes('safety.kneeDepth'));
  });

  // ------------------------------------------------------------ environments
  await check('Delaware: every A and B exercise fits as planned, with the plan\'s start load', () => {
    for (const type of ['A', 'B']) {
      const plan = planFor(type, 'env.delaware');
      eq(plan.skipped.length, 0, `${type} skipped`);
      for (const p of plan.items) { eq(p.exerciseId, p.plannedId, p.plannedId); eq(p.bodyweight, false, p.exerciseId); }
    }
    const ss = planFor('A', 'env.delaware').items.find(p => p.exerciseId === 'ex.split-squat');
    eq(ss.load.equipmentId, 'eq.db-15');
  });
  await check('Italy: every A and B exercise has a no-equipment version, each with a reason', () => {
    const kinds = new Set(homeItems);
    for (const type of ['A', 'B']) {
      const plan = planFor(type, 'env.italy');
      eq(plan.skipped.length, 0, `${type}: ${plan.skipped.map(s => s.exerciseId)}`);
      eq(plan.items.length, data.sessions.templates[type].blocks.flatMap(b => b.items).length);
      for (const p of plan.items) {
        const ex = library.get(p.exerciseId);
        for (const n of ex.needs) ok(kinds.has(n), `${ex.id} needs ${n}`);
        ok(!p.load || p.load.equipmentId === null, `${ex.id} has a load in Italy`);
        if (library.get(p.plannedId).load && library.get(p.plannedId).load.start !== null || p.plannedId !== p.exerciseId) ok(p.reason.text.length > 5, `${p.plannedId} reason`);
      }
    }
    const it = planFor('A', 'env.italy').items;
    eq(it.find(p => p.plannedId === 'ex.standing-chest-press').exerciseId, 'ex.counter-push-up');
    eq(it.find(p => p.plannedId === 'ex.split-squat').bodyweight, true);
    ok(/instead of/.test(it.find(p => p.plannedId === 'ex.one-arm-row').reason.text), 'swap reason text');
  });
  await check('Italy warm-up: band moves become bodyweight', () => {
    const w = planFor('A', 'env.italy').warmup;
    eq(w.length, 7); ok(w.find(p => p.exerciseId === 'ex.lateral-band-walk').bodyweight);
  });
  await check('load choices: bodyweight first (if allowed), then items easiest first', () => {
    const c = loadChoices(library.get('ex.fast-sit-to-stand'), 'env.delaware', equipment).map(x => x && x.id);
    deq(c, [null, 'eq.db-10', 'eq.db-15', 'eq.db-30']);
    deq(loadChoices(library.get('ex.one-arm-row'), 'env.delaware', equipment).map(x => x && x.id), ['eq.db-10', 'eq.db-15', 'eq.db-30']);
  });
  await check('an item marked "not here" is not used', () => {
    const eq2 = equipment.map(e => (e.kind === 'cord' ? { ...e, available: false } : e));
    const p = buildPlan({ type: 'A', templates: data.sessions, library, envId: 'env.delaware', equipment: eq2, homeItems, profile, t });
    eq(p.items.find(x => x.plannedId === 'ex.standing-chest-press').exerciseId, 'ex.counter-push-up');
  });

  // ------------------------------------------------------------ session choice
  const S = (id, type, date, status = 'completed', environmentId = 'env.delaware') => ({ id, sessionType: type, localDate: date, startedAt: `${date}T10:00:00Z`, status, environmentId, deleted: false });
  await check('first session is A', () => eq(nextSessionType([], {}, t).type, 'A'));
  await check('A and B alternate; a missed day changes nothing', () => {
    eq(nextSessionType([S('1', 'A', '2030-01-07')], {}, t).type, 'B');
    eq(nextSessionType([S('1', 'A', '2030-01-07'), S('2', 'B', '2030-01-09')], {}, t).type, 'A');
    eq(nextSessionType([S('1', 'A', '2030-01-07'), S('2', 'B', '2030-01-09')], {}, t).reason.ruleId, 'session.alternate');
  });
  await check('a session ended with no sets does not count; ended with sets does', () => {
    eq(nextSessionType([S('1', 'A', '2030-01-07', 'ended')], {}, t).type, 'A');
    eq(nextSessionType([S('1', 'A', '2030-01-07', 'ended')], { 1: 4 }, t).type, 'B');
    ok(!countsAsDone({ ...S('1', 'A', 'x'), deleted: true }, {}));
  });
  await check('never two sessions in one day; an open session is resumed', () => {
    eq(todayStatus([S('1', 'A', '2030-01-07')], '2030-01-07', {}, t).ok, false);
    eq(todayStatus([S('1', 'A', '2030-01-07')], '2030-01-08', {}, t).ok, true);
    eq(todayStatus([S('1', 'A', '2030-01-07', 'inProgress')], '2030-01-09', {}, t).inProgress.id, '1');
  });
  await check('back-to-back days are flagged', () => {
    ok(backToBack([S('1', 'A', '2030-01-07')], '2030-01-08', {}));
    ok(!backToBack([S('1', 'A', '2030-01-07')], '2030-01-09', {}));
  });
  await check('targets pre-fill from the last time, else from the plan', () => {
    const sess = S('1', 'A', '2030-01-07');
    const logs = [{ sessionId: '1', exerciseId: 'ex.split-squat', setNo: 1, value: 10, load: { equipmentId: 'eq.db-30' } }];
    const p = planFor('A', 'env.delaware', { setLogs: logs, sessionsById: new Map([['1', sess]]) }).items.find(x => x.exerciseId === 'ex.split-squat');
    eq(p.target.value, 10); eq(p.load.equipmentId, 'eq.db-30'); eq(p.reason.ruleId, 'plan.lastTime');
    const q = planFor('A', 'env.delaware').items.find(x => x.exerciseId === 'ex.split-squat');
    eq(q.target.value, 8); eq(q.reason.ruleId, 'plan.fromPlan');
  });
  await check('Italy then Delaware: Delaware loads come from the last Delaware session or the plan', () => {
    const del = S('d', 'A', '2030-01-05', 'completed', 'env.delaware');
    const ita = S('i', 'A', '2030-01-09', 'completed', 'env.italy');
    const ssLog = (sessionId, value, equipmentId) => ({ sessionId, exerciseId: 'ex.split-squat', setNo: 1, value, load: { equipmentId } });
    // only an Italy session so far: Delaware uses the plan
    let p = planFor('A', 'env.delaware', { setLogs: [ssLog('i', 14, null)], sessionsById: new Map([['i', ita]]) }).items.find(x => x.exerciseId === 'ex.split-squat');
    eq(p.load.equipmentId, 'eq.db-15', 'plan load'); eq(p.target.value, 8, 'plan value'); eq(p.reason.ruleId, 'plan.fromPlan');
    // an older Delaware session and a newer Italy one: Delaware uses the Delaware one
    const both = { setLogs: [ssLog('d', 10, 'eq.db-30'), ssLog('i', 14, null)], sessionsById: new Map([['d', del], ['i', ita]]) };
    p = planFor('A', 'env.delaware', both).items.find(x => x.exerciseId === 'ex.split-squat');
    eq(p.load.equipmentId, 'eq.db-30', 'Delaware load'); eq(p.target.value, 10, 'Delaware value'); eq(p.reason.ruleId, 'plan.lastTime');
    // the reverse: Italy takes its own last values, never Delaware's
    const q = planFor('A', 'env.italy', both).items.find(x => x.plannedId === 'ex.split-squat');
    eq(q.target.value, 14, 'Italy value'); eq(q.bodyweight, true);
    const r = planFor('A', 'env.italy', { setLogs: [ssLog('d', 10, 'eq.db-30')], sessionsById: new Map([['d', del]]) }).items.find(x => x.plannedId === 'ex.split-squat');
    eq(r.target.value, 8, 'Italy ignores Delaware reps');
  });
  await check('summary "last time": same environment only, earlier only, deleted sessions skipped', () => {
    const d1 = S('d1', 'A', '2030-01-05', 'completed', 'env.delaware');
    const it = S('it', 'A', '2030-01-09', 'completed', 'env.italy');
    const gone = { ...S('gone', 'A', '2030-01-10', 'completed', 'env.delaware'), deleted: true };
    const d2 = S('d2', 'A', '2030-01-13', 'completed', 'env.delaware');
    const later = S('d3', 'A', '2030-01-20', 'completed', 'env.delaware');
    const L = (sessionId, setNo, value, equipmentId) => ({ sessionId, exerciseId: 'ex.split-squat', setNo, value, measure: 'reps', load: { equipmentId } });
    const logs = [L('d1', 2, 9, 'eq.db-15'), L('d1', 1, 8, 'eq.db-15'), L('it', 1, 14, null), L('gone', 1, 99, 'eq.db-30'), L('d3', 1, 50, 'eq.db-30'), L('d2', 1, 10, 'eq.db-15')];
    const all = [d1, it, gone, d2, later];
    const p = previousSets(d2, all, logs).get('ex.split-squat');
    deq(p.map(x => [x.setNo, x.value, x.load.equipmentId]), [[1, 8, 'eq.db-15'], [2, 9, 'eq.db-15']], 'Delaware compares with the earlier Delaware session');
    eq(p[0].measure, 'reps');
    eq(previousSets(it, all, logs).has('ex.split-squat'), false, 'first Italy session: nothing to compare, so "new"');
    eq(previousSets(d1, all, logs).size, 0, 'first Delaware session: "new"');
  });
  await check('lastByExercise picks the newest session', () => {
    const ss = new Map([['1', S('1', 'A', '2030-01-07')], ['2', S('2', 'A', '2030-01-11')]]);
    const m = lastByExercise([
      { sessionId: '1', exerciseId: 'e', setNo: 1, value: 5, load: null },
      { sessionId: '2', exerciseId: 'e', setNo: 1, value: 7, load: null }], ss);
    eq(m.get('e').sets.get(1).value, 7);
  });

  // ------------------------------------------------------------ session steps
  await check('Session A order: warm-up, then pairs round by round with rests', () => {
    const plan = planFor('A', 'env.delaware');
    const st = steps(plan);
    eq(st.filter(s => s.kind === 'warmup').length, 7);
    const sets = st.filter(s => s.kind === 'set');
    eq(sets.length, plan.items.reduce((n, p) => n + p.target.sets, 0));
    const name = i => plan.items[i].exerciseId;
    const firstPair = sets.slice(3, 9).map(s => `${name(s.item)}#${s.setNo}`);
    deq(firstPair, ['ex.split-squat#1', 'ex.one-arm-row#1', 'ex.split-squat#2', 'ex.one-arm-row#2', 'ex.split-squat#3', 'ex.one-arm-row#3']);
    eq(st.filter(s => s.kind === 'rate').length, plan.items.length, 'one rating per exercise');
    const iSS3 = st.findIndex(s => s.kind === 'set' && name(s.item) === 'ex.split-squat' && s.setNo === 3);
    eq(st[iSS3 + 1].kind, 'rate', 'rating right after the last set');
    const restAfterRow1 = st[st.findIndex(s => s.kind === 'set' && name(s.item) === 'ex.one-arm-row' && s.setNo === 1) + 1];
    eq(restAfterRow1.kind, 'rest'); eq(restAfterRow1.sec, 90);
    ok(st[st.length - 1].kind !== 'rest', 'no rest at the very end');
  });
  await check('resume lands on the first step not done', () => {
    const plan = planFor('B', 'env.delaware');
    const st = steps(plan);
    const done = { warmup: new Set([0, 1, 2, 3, 4, 5, 6]), sets: new Set(['0|1', '0|2']), rated: new Set() };
    const c = cursor(st, done);
    eq(st[c].kind, 'set'); eq(st[c].item, 0); eq(st[c].setNo, 3);
    eq(cursor(st, { warmup: new Set(), sets: new Set(), rated: new Set() }), 0);
  });

  // ------------------------------------------------------------ rhythm
  await check('rhythm cues: "down, 2, 3, up" per rep, then done', () => {
    const c = cues([{ cue: 'down', sec: 3 }, { cue: 'up', sec: 1 }], 2, { startDelayMs: 0 });
    deq(c.map(x => x.say), ['down', '2', '3', 'up', 'down', '2', '3', 'up', 'done']);
    eq(c[4].atMs, 4000);
    eq(tempoLabel([{ cue: 'up', sec: 1, fast: true }, { cue: 'down', sec: 3 }]), 'X-3');
  });
  await check('hold cues: per side with a switch', () => {
    const c = holdCues(20, true);
    ok(c.some(x => x.kind === 'switch')); eq(c.filter(x => x.kind === 'phase').length, 2); eq(c[c.length - 1].say, 'done');
  });

  // ------------------------------------------------------------ compare, units
  await check('summary compare: heavier load is "up", more reps "up", first time "new"', () => {
    const rank = l => (l?.equipmentId ? equipmentById.get(l.equipmentId).resistance.lb : 0);
    const L = id => ({ equipmentId: id });
    const today = new Map([['a', [{ value: 8, load: L('eq.db-30') }]], ['b', [{ value: 10, load: L('eq.db-15') }]], ['c', [{ value: 5, load: null }]]]);
    const prev = new Map([['a', [{ value: 10, load: L('eq.db-15') }]], ['b', [{ value: 9, load: L('eq.db-15') }]]]);
    deq(compareRows(today, prev, rank).map(r => r.change), ['up', 'up', 'new']);
  });
  await check('units: pairs, cords, bands, kg display', () => {
    eq(loadLabel({ equipmentId: 'eq.db-30' }, equipmentById, { count: 2, t }), '2 × 30 lb');
    eq(loadLabel({ equipmentId: 'eq.cord-20' }, equipmentById, { t }), 'Cord 20 lb');
    eq(loadLabel({ equipmentId: 'eq.band-strong' }, equipmentById, { t }), 'Strong band');
    eq(loadLabel({ equipmentId: null }, equipmentById, { t }), 'Bodyweight');
    eq(weight(30, 'kg'), '13.6 kg');
    eq(loadLb({ equipmentId: 'eq.db-15' }, equipmentById), 15);
    eq(loadLb({ equipmentId: 'eq.cord-20' }, equipmentById), 20, 'cords count in Load (lb)');
    eq(loadLb({ equipmentId: 'eq.band-strong' }, equipmentById), null, 'bands have no lb');
  });

  // ------------------------------------------------------------ export and import
  const makeHistory = async () => {
    const r = await openRecords(openMemDb());
    const s = await r.create('session', { localDate: '2030-01-07', tz: 'UTC', sessionType: 'A', environmentId: 'env.delaware', checkInId: null, planned: [{ exerciseId: 'ex.split-squat', plannedId: 'ex.split-squat' }, { exerciseId: 'ex.counter-push-up', plannedId: 'ex.standing-chest-press' }], warmup: [], status: 'completed', startedAt: '2030-01-07T10:00:00Z' });
    let at = 0;
    const set = (exerciseId, planIndex, setNo, value, load, measure = 'reps') => r.create('setLog', { sessionId: s.id, exerciseId, planIndex, setNo, measure, value, load, tempo: null, at: `2030-01-07T10:${String(at++).padStart(2, '0')}:00Z` });
    for (const n of [1, 2, 3, 4]) await set('ex.split-squat', 0, n, 9 + (n > 2 ? 1 : 0), { equipmentId: 'eq.db-30', count: 2 });
    await set('ex.counter-push-up', 1, 1, 12, { equipmentId: null, none: true });
    await r.create('exerciseResult', { sessionId: s.id, exerciseId: 'ex.split-squat', planIndex: 0, difficulty: 3, pain: 'knee', note: 'felt "fine", mostly', nextTarget: null, rule: { ruleId: 'phase1.repeat', text: 'x' } });
    return { r, s };
  };
  await check('CSV header matches the Workout log spreadsheet exactly', async () => {
    const fixture = (await loadJson('tests/fixtures/workout-log-header.csv', 'text')).trim();
    eq(CSV_HEADER.join(','), fixture);
  });
  await check('CSV rows: one per exercise, sets 1–3, extra sets in notes, quotes escaped, swap noted', async () => {
    const { r } = await makeHistory();
    const rows = logRows({ sessions: await r.all('session'), setLogs: await r.all('setLog'), results: await r.all('exerciseResult'), library, equipmentById, t });
    eq(rows.length, 3);
    const ss = rows[1];
    deq(ss.slice(0, 10), ['2030-01-07', 'A', 'Split squat', 30, 'pair', 9, 9, 10, 3, 'knee']);
    ok(ss[10].includes('set 4: 10') && ss[10].includes('felt "fine"'), ss[10]);
    ok(rows[2][4].includes('instead of Standing chest press'), rows[2][4]);
    const csv = toCsv(rows);
    ok(csv.startsWith('\uFEFFDate,Session,'), 'BOM + header'); ok(csv.includes('felt ""fine"", mostly"'), 'escaped');
    eq(csvCell('a,b'), '"a,b"');
  });
  await check('JSON export → import restores everything, tombstones included', async () => {
    const { r } = await makeHistory();
    const extra = await r.create('setLog', { sessionId: 'gone', exerciseId: 'x', planIndex: 0, setNo: 1, measure: 'reps', value: 1, load: { equipmentId: null }, at: 'x' });
    await r.remove(extra);
    const json = await exportAll(r, { now: new Date('2030-01-08T00:00:00Z') });
    const chk = checkExport(json, recordsSchema); ok(chk.ok, chk.errors.join('; '));
    eq(chk.counts.setLog, 6);
    const r2 = await openRecords(openMemDb());
    await r2.create('session', { localDate: 'old' });
    await applyImport(r2, JSON.parse(JSON.stringify(json)));
    eq((await r2.all('session')).length, 1, 'old data replaced');
    eq((await r2.all('setLog')).length, 5); eq((await r2.all('setLog', { includeDeleted: true })).length, 6);
    const next = await r2.create('setLog', { sessionId: 'n' });
    ok(json.records.every(x => x.updatedAt < next.updatedAt), 'clock moved past imported stamps');
  });
  await check('import refuses a file that is not an AgeStrong export', () => {
    eq(checkExport({ hello: 1 }, recordsSchema).ok, false);
    const bad = { app: 'agestrong', format: 1, exportedAt: 'x', records: [{ type: 'setLog', id: 'x' }] };
    eq(checkExport(bad, recordsSchema).ok, false);
  });

  // ------------------------------------------------------------ strings
  await check('every reason, kind, pattern, muscle and flag has an English string', () => {
    const keys = [];
    for (const e of data.exercises.items) { keys.push(`pattern.${e.pattern}`, `level.${e.kneeLoad}`, `level.${e.spineLoad}`); for (const m of e.muscles) keys.push(`muscle.${m}`); for (const k of [...e.needs, ...(e.load?.kinds || [])]) keys.push(`kind.${k}`); }
    for (const e of equipment) keys.push(`kind.${e.kind}`);
    for (const k of homeItems) keys.push(`kind.${k}`);
    for (const id of ['session.first', 'session.alternate', 'session.oneADay', 'plan.fromPlan', 'plan.lastTime', 'plan.missing', 'fit.bodyweight', 'fit.bodyweightNote', 'fit.otherLoad', 'fit.swapped', 'fit.none', 'hard.excluded', 'phase1.repeat']) keys.push(`reason.${id}`);
    for (const f of ['swelling', 'locking', 'givingWay', 'painDownLeg', 'numbness', 'chestPain', 'dizziness']) keys.push(`flag.${f}`);
    const missing = [...new Set(keys)].filter(k => !has(k));
    ok(missing.length === 0, missing.join(', '));
  });

  for (const x of extra) await check(x.name, x.fn);
  const pass = results.filter(r => r.ok).length;
  return { results: [...results], pass, fail: results.length - pass, total: results.length };
}
