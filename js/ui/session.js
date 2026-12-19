// session.js — training: warm-up, exercise cards, set logging (≤ 2 taps),
// rest and hold timers, rhythm cues, difficulty and pain, undo, end and stop.
// Every tap that logs something is written to IndexedDB before the screen
// moves on (NFR-2). The position in the session is derived from what is
// logged, so closing the app at any moment loses nothing.

import { h, mount } from '../dom.js';
import { t } from '../i18n.js';
import { steps as stepList, cursor } from '../engine/session.js';
import { loadChoices } from '../engine/fit.js';
import { cardNotes, RED_FLAGS } from '../engine/safety.js';
import { reason } from '../engine/reasons.js';
import { cues as tempoCues, holdCues } from '../engine/tempo.js';
import { localDate, timeZone } from '../data/store.js';
import { RULES_VERSION } from '../engine/reasons.js';
import * as audio from '../audio.js';
import * as wake from '../wakelock.js';
import { countdown } from '../timer.js';
import { targetText, loadText, figurePair, range } from './format.js';
import { markData } from '../app.js';

const STEP = { reps: 1, steps: 1, seconds: 5, metres: 5 };
const ui = { pending: new Map(), rest: null, stopRhythm: null, overlay: null };

/** Called from Today: creates the session record and opens it. */
export async function startSession(app, plan, envId) {
  audio.unlock();
  const { records } = app.store;
  const now = new Date();
  const s = await records.create('session', {
    localDate: localDate(now), tz: timeZone(), sessionType: plan.sessionType, environmentId: envId, checkInId: null,
    warmup: plan.warmup, planned: plan.items, warmupDone: [], status: 'inProgress',
    startedAt: now.toISOString(), endedAt: null, durationMin: null, stopReason: null, rulesVersion: RULES_VERSION,
  });
  ui.pending.clear();
  const n = (await app.store.sessions()).length;
  markData(n);
  app.go('session');
  return s;
}

async function loadState(app) {
  const sessions = await app.store.sessions();
  const s = sessions.filter(x => x.status === 'inProgress').sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
  if (!s) return null;
  const logs = await app.store.setLogsFor(s.id);
  const results = await app.store.resultsFor(s.id);
  const planned = { warmup: s.warmup || [], items: s.planned };
  const list = stepList(planned);
  const done = {
    warmup: new Set(s.warmupDone || []),
    sets: new Set(logs.map(l => `${l.planIndex}|${l.setNo}`)),
    rated: new Set(results.map(r => r.planIndex)),
  };
  return { s, logs, results, planned, list, done, at: cursor(list, done) };
}

export async function render(app, root) {
  app.inSession = true;
  const st = await loadState(app);
  if (!st) { app.inSession = false; app.go('today'); return; }
  audio.setMode(await app.store.setting('cueMode', 'voice'));
  wake.keepAwake();
  if (st.at >= st.list.length) return finish(app, st.s, 'completed');
  const step = st.list[st.at];
  if (step.kind === 'warmup') return warmupCard(app, root, st, step);
  if (step.kind === 'rate') return rateCard(app, root, st, step);
  return setCard(app, root, st, step);
}

// ---------------------------------------------------------------- top bar
function topBar(app, st, label) {
  const total = st.list.filter(s => s.kind !== 'rest').length;
  const doneCount = st.list.slice(0, st.at).filter(s => s.kind !== 'rest').length;
  const mode = audio.getMode();
  const modeIcon = { voice: '🗣️', beep: '🔔', off: '🔇' }[mode];
  return [
    h('div', { class: 'session-top' },
      h('button', { class: 'icon-btn', 'aria-label': t('session.end'), onclick: () => endEarly(app, st) }, '✕'),
      h('span', { class: 'pos grow' }, label),
      h('button', { class: 'icon-btn mode-btn', 'aria-label': `${t('session.cueMode')}: ${t(`cue.${mode}`)}`, onclick: async () => {
        const next = { voice: 'beep', beep: 'off', off: 'voice' }[mode];
        audio.setMode(next); audio.unlock(); audio.sample(t(`cue.${next}`));
        await app.store.setSetting('cueMode', next); app.render();
      } }, h('span', { 'aria-hidden': 'true' }, modeIcon), h('span', { class: 'mode-name' }, t(`cue.${mode}`))),
      h('button', { class: 'icon-btn danger', 'aria-label': t('session.stop'), onclick: () => stopSheet(app, st) }, '⚠')),
    h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': doneCount },
      h('div', { style: { width: `${Math.round((doneCount / Math.max(1, total)) * 100)}%` } })),
  ];
}

// ---------------------------------------------------------------- warm-up
function warmupCard(app, root, st, step) {
  const p = st.planned.warmup[step.index];
  const ex = app.store.library.get(p.exerciseId);
  const isTimed = p.target.measure === 'seconds';
  const markDone = async () => {
    const fresh = await app.store.session(st.s.id);
    await app.store.records.update(fresh, { warmupDone: [...new Set([...(fresh.warmupDone || []), step.index])] });
    app.render();
  };
  const skipAll = async () => {
    const fresh = await app.store.session(st.s.id);
    await app.store.records.update(fresh, { warmupDone: st.planned.warmup.map((_, i) => i) });
    app.render();
  };
  mount(root,
    ...topBar(app, st, t('session.warmupPos', { n: step.index + 1, total: st.planned.warmup.length })),
    h('p', { class: 'muted' }, t('session.warmup')),
    figurePair(app, ex, { hideLoad: p.bodyweight }),
    h('div', { class: 'ex-name' }, ex.name),
    h('p', { class: 'setline' }, warmupTarget(p.target), p.load ? h('span', { class: 'muted' }, ` · ${loadText(app, p.load, ex)}`) : null),
    p.bodyweight ? h('p', { class: 'reason' }, p.reason.text) : null,
    h('ul', { class: 'cues' }, ex.cues.map(c => h('li', {}, c))),
    ...notes(app, ex),
    h('p', {}, h('button', { class: 'ghost', onclick: skipAll }, t('session.skipWarmup'))),
    dock(isTimed
      ? h('button', { class: 'primary big', onclick: () => holdTimer(app, { seconds: p.target.min, perSide: false, label: ex.name, onDone: markDone }) }, t('session.startTimer', { s: fmtSec(p.target.min) }))
      : h('button', { class: 'primary big', onclick: e => { e.currentTarget.disabled = true; audio.unlock(); markDone(); } }, '✓ ', t('session.done'))));
}
function warmupTarget(tg) {
  if (tg.measure === 'seconds') return fmtSec(tg.min);
  return `${range(tg.min, tg.max)} ${t(`measure.${tg.measure}`)}${tg.perSide ? ` ${t('target.perWay')}` : ''}`;
}
const fmtSec = s => (s >= 60 && s % 60 === 0 ? t('time.min', { n: s / 60 }) : t('time.sec', { n: s }));

// ---------------------------------------------------------------- set card
function setCard(app, root, st, step) {
  const p = st.planned.items[step.item];
  const ex = app.store.library.get(p.exerciseId);
  const exNo = itemOrder(st).indexOf(step.item) + 1;
  const key = `${step.item}|${step.setNo}`;
  // pre-fill: what you changed on this card, else your previous set today, else the plan
  const prevToday = st.logs.filter(l => l.planIndex === step.item).sort((a, b) => b.setNo - a.setNo)[0];
  if (!ui.pending.has(key)) {
    ui.pending.set(key, {
      value: prevToday ? prevToday.value : p.target.value,
      equipmentId: prevToday ? prevToday.load?.equipmentId ?? null : p.load?.equipmentId ?? null,
    });
  }
  const pend = ui.pending.get(key);
  const tg = p.target;
  const choices = ex.load ? loadChoices(ex, st.s.environmentId, app.store.equipment) : [];
  const loadNow = ex.load ? { equipmentId: pend.equipmentId, also: p.load?.also || [] } : null;
  const bodyweightNow = ex.load && !pend.equipmentId;

  const log = async (value = pend.value) => {
    const load = ex.load ? { equipmentId: pend.equipmentId, count: ex.load.count, also: p.load?.also || [] } : { equipmentId: null, none: true };
    await app.store.records.create('setLog', {
      sessionId: st.s.id, exerciseId: ex.id, planIndex: step.item, setNo: step.setNo,
      measure: tg.measure, value, load, tempo: p.tempo, at: new Date().toISOString(),
    });
    stopRhythm();
    // rest next?
    const next = st.list[st.at + 1];
    if (next && next.kind === 'rest') return restTimer(app, st, next);
    app.render();
  };

  const unit = t(`measure.${tg.measure}`);
  const valueStep = STEP[tg.measure] || 1;
  const valEl = h('div', { class: 'num' }, String(pend.value));
  const doneBtn = h('button', { class: 'primary big', onclick: e => { e.currentTarget.disabled = true; audio.unlock(); log(); } }, `✓ ${t('session.done')} · ${pend.value} ${unit}`);
  const setVal = v => {
    pend.value = Math.max(0, v);
    valEl.textContent = String(pend.value);
    doneBtn.textContent = `✓ ${t('session.done')} · ${pend.value} ${unit}`;
  };

  const loadRow = ex.load ? h('div', { class: 'stepper' },
    h('button', { 'aria-label': t('session.lighter'), disabled: choiceIndex(choices, pend.equipmentId) <= 0 ? true : null, onclick: () => { pend.equipmentId = shift(choices, pend.equipmentId, -1); app.render(); } }, '◀'),
    h('div', { class: 'val' }, h('div', { style: { fontSize: '1.35rem', fontWeight: 800 } }, loadText(app, loadNow, ex)), h('div', { class: 'unit' }, t('session.load'))),
    h('button', { 'aria-label': t('session.heavier'), disabled: choiceIndex(choices, pend.equipmentId) >= choices.length - 1 ? true : null, onclick: () => { pend.equipmentId = shift(choices, pend.equipmentId, 1); app.render(); } }, '▶')) : null;

  const lastSet = st.logs.slice().sort((a, b) => (a.at < b.at ? 1 : -1))[0];
  const extra = [];
  if (tg.measure === 'seconds') {
    extra.push(h('button', { class: 'big', onclick: () => holdTimer(app, { seconds: pend.value, perSide: tg.perSide, label: ex.name, onDone: secs => log(secs) }) }, '▶ ', t('session.hold', { s: pend.value })));
  } else if (ex.tempo && tg.measure === 'reps') {
    extra.push(rhythmButton(ex, pend.value, tg.holdSec));
  }

  mount(root,
    ...topBar(app, st, t('session.pos', { n: exNo, total: st.planned.items.length })),
    h('p', { class: 'muted', style: { margin: '0' } }, `${p.blockLabel} · `, h('strong', {}, t('session.setOf', { n: step.setNo, total: tg.sets }))),
    figurePair(app, ex, { hideLoad: bodyweightNow || !ex.load }),
    h('div', { class: 'ex-name' }, ex.name),
    h('p', { class: 'setline' }, targetText(tg), p.tempo ? h('span', { class: 'muted small' }, ` · ${t('session.tempo', { tempo: p.tempo })}`) : null),
    p.reason && (p.plannedId !== p.exerciseId || p.bodyweight || p.reason.ruleId.startsWith('fit.')) ? h('p', { class: 'reason' }, p.reason.text) : null,
    loadRow,
    h('div', { class: 'stepper' },
      h('button', { 'aria-label': t('session.less'), onclick: () => setVal(pend.value - valueStep) }, '−'),
      h('div', { class: 'val' }, valEl, h('div', { class: 'unit' }, unit + (tg.perSide ? ` ${t('target.perSide')}` : ''))),
      h('button', { 'aria-label': t('session.more'), onclick: () => setVal(pend.value + valueStep) }, '+')),
    ...extra,
    h('ul', { class: 'cues' }, ex.cues.map(c => h('li', {}, c))),
    ...notes(app, ex),
    lastSet ? h('p', {}, h('button', { class: 'ghost', onclick: () => undo(app, st) }, '↩ ', t('session.undo'))) : null,
    dock(doneBtn));
}

function itemOrder(st) {
  const seen = [];
  for (const s of st.list) if (s.kind === 'set' && !seen.includes(s.item)) seen.push(s.item);
  return seen;
}
function choiceIndex(choices, id) { return choices.findIndex(c => (c ? c.id : null) === (id ?? null)); }
function shift(choices, id, d) {
  const i = choiceIndex(choices, id);
  const j = Math.min(choices.length - 1, Math.max(0, (i < 0 ? 0 : i) + d));
  return choices[j] ? choices[j].id : null;
}
function notes(app, ex) {
  const out = [];
  if (ex.safetyNote) out.push(h('p', { class: 'safety' }, '⚠ ', ex.safetyNote));
  else for (const k of cardNotes(ex, app.store.profile)) out.push(h('p', { class: 'safety' }, '⚠ ', t(k)));
  return out;
}
function dock(...buttons) { return h('div', { class: 'dock at-bottom' }, h('div', { class: 'inner' }, ...buttons)); }

// ---------------------------------------------------------------- rhythm (FR-20)
function rhythmButton(ex, reps) {
  const status = h('span', {});
  const btn = h('button', { class: 'big' }, '▶ ', t('session.rhythm'), status);
  btn.onclick = () => {
    if (ui.stopRhythm) { stopRhythm(); btn.replaceChildren('▶ ', t('session.rhythm')); return; }
    audio.unlock();
    const list = tempoCues(ex.tempo, reps);
    btn.replaceChildren('■ ', t('session.stopRhythm'), ' · ', status);
    status.textContent = t('session.repOf', { n: 1, total: reps });
    ui.stopRhythm = audio.playCues(list, c => {
      status.textContent = c.kind === 'end' ? t('session.allReps') : t('session.repOf', { n: c.rep, total: reps });
      if (c.kind === 'end') { ui.stopRhythm = null; btn.replaceChildren('▶ ', t('session.rhythm'), ' · ', status); }
    });
  };
  return btn;
}
function stopRhythm() { if (ui.stopRhythm) { ui.stopRhythm(); ui.stopRhythm = null; } }

// ---------------------------------------------------------------- timers
function overlay(...children) {
  closeOverlay();
  const el = h('div', { class: 'timer', role: 'dialog', 'aria-modal': 'true' }, ...children);
  document.body.append(el);
  ui.overlay = el;
  return el;
}
function closeOverlay() { if (ui.overlay) { ui.overlay.remove(); ui.overlay = null; } }
function flash(el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }

function restTimer(app, st, restStep) {
  const nextSet = st.list.slice(st.at + 2).find(s => s.kind === 'set' || s.kind === 'rate');
  const nextText = nextSet && nextSet.kind === 'set'
    ? t('session.nextUp', { name: app.store.library.get(st.planned.items[nextSet.item].exerciseId).name, n: nextSet.setNo })
    : '';
  const count = h('div', { class: 'count' }, String(restStep.sec));
  let timer;
  const finish = () => { timer.stop(); closeOverlay(); app.render(); };
  const el = overlay(
    h('div', { class: 'label' }, t('session.rest')), count, h('div', { class: 'next' }, nextText),
    h('div', { class: 'row' },
      h('button', { class: 'big', onclick: () => timer.add(15) }, '+15 s'),
      h('button', { class: 'primary big', onclick: finish }, t('session.skipRest'))),
    h('button', { class: 'ghost', onclick: async () => { timer.stop(); closeOverlay(); await undo(app, st); } }, '↩ ', t('session.undo')));
  timer = countdown(restStep.sec, {
    onTick: s => { count.textContent = String(s); if (s === 10) audio.cue(t('cue.tenSeconds'), 'count'); if (s <= 3 && s > 0) audio.beep(660, 90); },
    onEnd: () => { audio.alarm(t('cue.go')); flash(el); setTimeout(finish, 1200); },
  });
}

/** A hold (plank, stance, timed warm-up). onDone(secondsHeld). */
function holdTimer(app, { seconds, perSide, label, onDone }) {
  audio.unlock();
  const sides = perSide ? 2 : 1;
  const count = h('div', { class: 'count' }, String(seconds));
  const sideEl = h('div', { class: 'next' }, perSide ? t('session.side', { n: 1 }) : '');
  const labelEl = h('div', { class: 'label' }, label);
  let side = 1, timer = null, held = [], getReady = 3;
  const el = overlay(labelEl, count, sideEl,
    h('div', { class: 'row' },
      h('button', { class: 'big', onclick: () => { timer?.stop(); audio.stopSpeaking(); closeOverlay(); } }, t('session.cancel')),
      h('button', { class: 'primary big', onclick: () => { const secs = timer ? timer.elapsed() : 0; timer?.stop(); held.push(secs); done(); } }, t('session.stopHold'))));
  const done = () => {
    closeOverlay();
    const value = Math.min(...held.length ? held : [0]);
    onDone(value);
  };
  const runSide = () => {
    sideEl.textContent = perSide ? t('session.side', { n: side }) : '';
    audio.cue(side === 1 ? t('cue.hold') : t('cue.otherSide'), 'phase');
    timer = countdown(seconds, {
      onTick: s => {
        count.textContent = String(s);
        const el2 = seconds - s;
        if (s > 5 && el2 > 0 && el2 % 10 === 0) audio.cue(String(el2), 'count');
        if (s <= 5 && s > 0) audio.cue(String(s), 'count');
      },
      onEnd: () => {
        held.push(seconds);
        if (side < sides) {
          side += 1; audio.cue(t('cue.switch'), 'phase'); flash(el);
          let k = 5; count.textContent = '…'; sideEl.textContent = t('session.switch');
          const iv = setInterval(() => { k -= 1; if (k <= 0) { clearInterval(iv); runSide(); } }, 1000);
        } else { audio.alarm(t('cue.done')); flash(el); setTimeout(done, 1200); }
      },
    });
  };
  // a short get-ready countdown so you can take position
  count.textContent = String(getReady); sideEl.textContent = t('session.getReady');
  audio.cue(t('cue.getReady'), 'phase');
  const iv = setInterval(() => {
    getReady -= 1;
    if (getReady > 0) { count.textContent = String(getReady); audio.beep(660, 80); }
    else { clearInterval(iv); runSide(); }
  }, 1000);
}

// ---------------------------------------------------------------- difficulty and pain
function rateCard(app, root, st, step) {
  const p = st.planned.items[step.item];
  const ex = app.store.library.get(p.exerciseId);
  let pain = 'no', note = '';
  const painRow = h('div', { class: 'seg' });
  const drawPain = () => mount(painRow, ...['no', 'knee', 'back', 'other'].map(k =>
    h('button', { 'aria-pressed': pain === k ? 'true' : 'false', onclick: () => { pain = k; drawPain(); } }, t(`pain.${k}`))));
  drawPain();
  const save = async difficulty => {
    const sets = st.logs.filter(l => l.planIndex === step.item);
    const last = sets.sort((a, b) => b.setNo - a.setNo)[0];
    await app.store.records.create('exerciseResult', {
      sessionId: st.s.id, exerciseId: ex.id, planIndex: step.item, difficulty, pain, note: note.trim(),
      nextTarget: last ? { value: last.value, load: last.load } : null,
      rule: reason('phase1.repeat', {}, t),
    });
    app.render();
  };
  mount(root,
    ...topBar(app, st, t('session.rateTitle')),
    h('div', { class: 'ex-name' }, ex.name),
    h('p', { class: 'muted' }, t('session.rateIntro')),
    h('h3', {}, t('session.painQ')), painRow,
    h('label', { class: 'field' }, t('session.note'),
      h('textarea', { rows: 3, placeholder: t('session.notePlaceholder'), oninput: e => (note = e.target.value) })),
    h('p', {}, h('button', { class: 'ghost', onclick: () => undo(app, st) }, '↩ ', t('session.undo'))),
    h('div', { class: 'dock at-bottom' }, h('div', { class: 'inner', style: { flexDirection: 'column' } },
      h('strong', { class: 'center' }, t('session.howHard')),
      h('div', { class: 'diff' }, [1, 2, 3, 4, 5].map(d =>
        h('button', { class: d === 3 ? 'primary' : '', onclick: e => { e.currentTarget.disabled = true; save(d); } }, String(d), h('small', {}, t(`difficulty.${d}`))))))));
}

// ---------------------------------------------------------------- undo, end, stop
async function undo(app, st) {
  const { records } = app.store;
  const logs = await app.store.setLogsFor(st.s.id);
  const results = await app.store.resultsFor(st.s.id);
  const all = [...logs, ...results].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  if (all[0]) {
    await records.remove(all[0]);
    if (all[0].type === 'setLog') ui.pending.delete(`${all[0].planIndex}|${all[0].setNo}`);
  }
  app.render();
}

async function finish(app, s, status, stopReason = null) {
  const { records } = app.store;
  const fresh = await app.store.session(s.id);
  const end = new Date();
  const logs = await app.store.setLogsFor(s.id);
  if (status !== 'completed' && logs.length === 0 && status !== 'stopped') {
    await records.remove(fresh);                 // nothing logged: as if never started
    leave(app); app.go('today'); return;
  }
  await records.update(fresh, {
    status, endedAt: end.toISOString(), stopReason,
    durationMin: Math.round((end - new Date(fresh.startedAt)) / 60000),
  });
  leave(app);
  app.go(`summary/${s.id}`);
}
function leave(app) { app.inSession = false; ui.pending.clear(); stopRhythm(); closeOverlay(); wake.release(); }

function endEarly(app, st) {
  closeOverlay();
  const el = overlay(
    h('div', { class: 'label' }, t('session.endQ')),
    h('p', { class: 'next' }, t('session.endExplain')),
    h('div', { class: 'row' },
      h('button', { class: 'big', onclick: closeOverlay }, t('session.keepGoing')),
      h('button', { class: 'danger solid big', onclick: () => { closeOverlay(); finish(app, st.s, 'ended'); } }, t('session.endNow'))));
  return el;
}

function stopSheet(app, st) {
  overlay(
    h('div', { class: 'label' }, t('stop.title')),
    h('p', { class: 'next' }, t('stop.intro')),
    h('div', { style: { display: 'grid', gap: '.5rem', width: '100%', maxWidth: '30rem' } },
      RED_FLAGS.map(f => h('button', { class: 'danger big', onclick: () => stopped(app, st, f) }, t(`flag.${f}`)))),
    h('button', { class: 'big', onclick: closeOverlay }, t('session.cancel')));
}

async function stopped(app, st, flag) {
  audio.stopSpeaking();
  const fresh = await app.store.session(st.s.id);
  const end = new Date();
  await app.store.records.update(fresh, {
    status: 'stopped', stopReason: flag, endedAt: end.toISOString(),
    durationMin: Math.round((end - new Date(fresh.startedAt)) / 60000),
  });
  leave(app);
  overlay(
    h('div', { class: 'label', style: { color: 'var(--danger)', fontSize: '1.8rem' } }, t('stop.stopNow')),
    h('p', { class: 'next', style: { color: 'var(--fg)', fontSize: '1.3rem' } }, t('stop.doctor', { flag: t(`flag.${flag}`) })),
    h('p', { class: 'next' }, t('stop.noDiagnosis')),
    h('button', { class: 'primary big', onclick: () => { closeOverlay(); app.go(`summary/${st.s.id}`); } }, t('stop.ok')));
}
