// summary.js — after a session (FR-8): what was done, what changed since last
// time, what the next session will be. Also the way back to old sessions.

import { h, mount } from '../dom.js';
import { t } from '../i18n.js';
import { rows as compareRows } from '../engine/compare.js';
import { nextSessionType } from '../engine/session.js';
import { loadRank } from '../units.js';
import { loadText, fmtDate, fmtTime } from './format.js';
import { saveBackup } from './settings.js';

export async function render(app, root, params) {
  const { store } = app;
  const s = await store.records.get('session', params[0]);
  if (!s) return mount(root, h('p', {}, t('summary.notFound')), h('a', { href: '#/history' }, t('history.title')));
  const logs = (await store.setLogsFor(s.id)).sort((a, b) => (a.at < b.at ? -1 : 1));
  const results = await store.resultsFor(s.id);
  const allSessions = await store.sessions();
  const earlier = new Map(allSessions.filter(x => x.startedAt < s.startedAt).map(x => [x.id, x]));
  const allLogs = (await store.setLogs()).filter(l => earlier.has(l.sessionId));

  // today's sets per exercise, in the order done
  const today = new Map();
  for (const l of logs) { if (!today.has(l.exerciseId)) today.set(l.exerciseId, []); today.get(l.exerciseId).push(l); }
  // the newest earlier session with sets for each exercise
  const prev = new Map();
  for (const exId of today.keys()) {
    const cand = allLogs.filter(l => l.exerciseId === exId);
    if (!cand.length) continue;
    const newest = cand.reduce((a, b) => (earlier.get(a.sessionId).startedAt > earlier.get(b.sessionId).startedAt ? a : b)).sessionId;
    prev.set(exId, cand.filter(l => l.sessionId === newest).sort((a, b) => a.setNo - b.setNo));
  }
  const cmp = compareRows(today, prev, l => loadRank(l, store.equipmentById));

  const sessionName = t(`session.name.${s.sessionType}`);
  const status = { completed: t('summary.completed'), ended: t('summary.ended'), stopped: t('summary.stopped'), inProgress: t('summary.inProgress') }[s.status];
  const setCount = await store.setCountBySession();
  const next = nextSessionType(allSessions, setCount, t);

  const setsText = (sets, ex) => {
    const unit = t(`measure.${sets[0].measure}`);
    const load = sets[0].load && !sets[0].load.none ? ` · ${loadText(app, sets[0].load, ex)}` : '';
    return `${sets.map(x => x.value).join(' / ')} ${unit}${load}`;
  };

  mount(root,
    h('h1', {}, s.status === 'completed' ? '✓ ' : '', t('summary.title', { name: sessionName })),
    h('p', { class: 'muted' }, `${fmtDate(s.localDate)} · ${fmtTime(s.startedAt)} · ${status}`,
      s.durationMin != null ? ` · ${t('summary.minutes', { n: s.durationMin })}` : '',
      ` · ${store.environment(s.environmentId)?.name || ''}`),
    s.status === 'stopped' ? h('div', { class: 'notice error' }, t('stop.doctor', { flag: t(`flag.${s.stopReason}`) })) : null,
    h('p', {}, t('summary.counts', { sets: logs.length, exercises: today.size })),
    h('h2', {}, t('summary.done')),
    cmp.length ? h('table', { class: 'sum' },
      h('thead', {}, h('tr', {}, h('th', {}, t('summary.exercise')), h('th', {}, t('summary.today')), h('th', {}, t('summary.lastTime')))),
      h('tbody', {}, cmp.map(r => {
        const ex = store.library.get(r.exerciseId) || { name: r.exerciseId };
        const res = results.find(x => x.exerciseId === r.exerciseId);
        const arrow = { up: h('span', { class: 'up' }, ' ▲'), down: h('span', { class: 'down' }, ' ▼'), same: h('span', { class: 'muted' }, ' ='), new: h('div', { class: 'muted' }, t('summary.new')) }[r.change];
        return h('tr', {},
          h('td', {}, h('strong', {}, ex.name), res ? h('div', { class: 'small muted' }, t('summary.difficulty', { d: res.difficulty }), res.pain !== 'no' ? ` · ${t('summary.pain', { where: t(`pain.${res.pain}`) })}` : '', res.note ? ` · “${res.note}”` : '') : null),
          h('td', {}, setsText(r.today, ex), arrow),
          h('td', { class: 'muted' }, r.previous ? setsText(r.previous, ex) : '—'));
      }))) : h('p', { class: 'muted' }, t('summary.nothing')),
    h('h2', {}, t('summary.next')),
    h('p', {}, t('summary.nextText', { name: t(`session.name.${next.type}`) })),
    h('p', { class: 'reason' }, t('summary.phase1')),
    h('div', { class: 'row wrap no-print' },
      h('button', { onclick: () => saveBackup(app) }, '💾 ', t('backup.save')),
      h('a', { class: 'btn', href: `#/print/${s.id}` }, '🖨 ', t('summary.print'))),
    h('div', { class: 'dock' }, h('div', { class: 'inner' }, h('button', { class: 'primary big', onclick: () => app.go('today') }, t('summary.close')))));
}
