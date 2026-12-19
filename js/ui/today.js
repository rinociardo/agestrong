// today.js — the opening screen: where you are, today's session, Start.

import { h, mount } from '../dom.js';
import { t } from '../i18n.js';
import { nextSessionType, todayStatus, backToBack, buildPlan } from '../engine/session.js';
import { localDate } from '../data/store.js';
import { targetText, loadText, thumb, fmtDate } from './format.js';
import { startSession } from './session.js';

export async function render(app, root) {
  const { store } = app;
  const today = localDate();
  const envId = await store.currentEnvironmentId();
  const env = store.environment(envId);
  const sessions = await store.sessions();
  const setCount = await store.setCountBySession();
  const status = todayStatus(sessions, today, setCount, t);

  const parts = [h('h1', {}, t('today.title'), h('span', { class: 'muted small' }, ` · ${fmtDate(today)}`))];

  // --- notices
  if (app.dataCleared) parts.push(h('div', { class: 'notice error' }, t('today.dataCleared'), ' ', h('a', { href: '#/settings' }, t('today.restoreLink'))));
  if (app.isIOS() && !app.standalone()) parts.push(h('div', { class: 'notice' }, h('strong', {}, t('install.title')), h('br'), t('install.body')));
  if (app.storageMode === 'memory') parts.push(h('div', { class: 'notice error' }, t('app.memoryOnly')));
  for (const e of store.errors) parts.push(h('div', { class: 'notice error small' }, t('app.dataError'), ' ', e));
  const lastBackup = await store.setting('lastBackup', null);
  const hasData = Object.keys(setCount).length > 0;
  if (hasData && (!lastBackup || (Date.now() - Date.parse(lastBackup)) > 7 * 864e5))
    parts.push(h('div', { class: 'notice' }, lastBackup ? t('backup.reminder', { date: fmtDate(lastBackup.slice(0, 10)) }) : t('backup.never'), ' ',
      h('a', { href: '#/settings' }, t('backup.link'))));

  // --- environment: one tap
  parts.push(h('h2', {}, t('today.where')));
  parts.push(h('div', { class: 'seg' }, store.environments.map(e =>
    h('button', {
      'aria-pressed': e.id === envId ? 'true' : 'false',
      onclick: async () => { await store.setSetting('environmentId', e.id); app.render(); },
    }, e.name))));
  parts.push(h('p', { class: 'small' }, h('a', { href: `#/env/${envId}` }, t('today.editEnv', { name: env?.name || '' }))));

  let dock = null;
  if (status.inProgress) {
    const s = status.inProgress;
    parts.push(h('div', { class: 'card' }, h('h2', {}, t('today.inProgress', { name: t(`session.name.${s.sessionType}`) })),
      h('p', { class: 'muted' }, t('today.startedAt', { date: fmtDate(s.localDate) }))));
    dock = h('button', { class: 'primary big', onclick: () => app.go('session') }, t('today.resume'));
  } else if (status.doneToday) {
    const s = status.doneToday;
    parts.push(h('div', { class: 'card' }, h('h2', {}, '✓ ', t('today.doneToday', { name: t(`session.name.${s.sessionType}`) })),
      h('p', {}, status.reason.text)));
    dock = h('button', { class: 'big', onclick: () => app.go(`summary/${s.id}`) }, t('today.seeSummary'));
  } else {
    const next = nextSessionType(sessions, setCount, t);
    const sessionsById = new Map(sessions.map(s => [s.id, s]));
    const plan = buildPlan({
      type: next.type, templates: store.templates, library: store.library, envId,
      equipment: store.equipment, homeItems: store.homeItems, profile: store.profile,
      setLogs: await store.setLogs(), sessionsById, t,
    });
    parts.push(h('h2', {}, plan.name), h('p', { class: 'reason' }, next.reason.params?.lastDate ? t(next.reason.textKey, { ...next.reason.params, lastDate: fmtDate(next.reason.params.lastDate) }) : next.reason.text));
    if (backToBack(sessions, today, setCount)) parts.push(h('div', { class: 'notice' }, t('today.backToBack')));
    parts.push(h('p', { class: 'muted' }, t('today.warmupLine', { n: plan.warmup.length, min: store.templates.warmup.minutes })));
    parts.push(planList(app, plan));
    for (const s of plan.skipped) parts.push(h('div', { class: 'notice small' }, s.reason.text));
    parts.push(h('p', { class: 'small' }, h('a', { href: `#/print/${next.type}` }, t('today.printPlan'))));
    dock = h('button', {
      class: 'primary big',
      onclick: async ev => { ev.currentTarget.disabled = true; await startSession(app, plan, envId); },
    }, t('today.start', { name: plan.name }));
  }

  mount(root, ...parts, dock && h('div', { class: 'dock' }, h('div', { class: 'inner' }, dock)));
}

function planList(app, plan) {
  let lastBlock = null;
  const lis = [];
  for (const p of plan.items) {
    const ex = app.store.library.get(p.exerciseId);
    if (p.blockLabel !== lastBlock) { lis.push(h('li', {}, h('h3', {}, p.blockLabel))); lastBlock = p.blockLabel; }
    const swapped = p.plannedId !== p.exerciseId || p.bodyweight || p.reason.ruleId.startsWith('fit.');
    lis.push(h('li', {}, h('a', { href: `#/library/${encodeURIComponent(ex.id)}` },
      thumb(app, ex, { hideLoad: p.bodyweight }),
      h('span', { class: 'grow' },
        h('span', { class: 'title' }, ex.name), h('br'),
        h('span', {}, targetText(p.target)), p.load ? h('span', { class: 'muted' }, ` · ${loadText(app, p.load, ex)}`) : null,
        swapped ? h('span', { class: 'reason', style: { display: 'block' } }, p.reason.text) : null))));
  }
  return h('ul', { class: 'list' }, lis);
}
