// history.js — past sessions, newest first, each opening its summary.

import { h, mount } from '../dom.js';
import { t } from '../i18n.js';
import { fmtDate, fmtTime } from './format.js';

export async function render(app, root) {
  const sessions = (await app.store.sessions()).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  const counts = await app.store.setCountBySession();
  mount(root,
    h('h1', {}, t('history.title')),
    sessions.length ? null : h('p', { class: 'muted' }, t('history.empty')),
    h('ul', { class: 'list' }, sessions.map(s => h('li', {}, h('a', { href: s.status === 'inProgress' ? '#/session' : `#/summary/${s.id}` },
      h('span', { class: 'grow' },
        h('span', { class: 'title' }, t(`session.name.${s.sessionType}`)), ' ',
        h('span', { class: 'badge' }, t(`status.${s.status}`)), h('br'),
        h('span', { class: 'muted small' }, `${fmtDate(s.localDate)} · ${fmtTime(s.startedAt)} · ${t('history.sets', { n: counts[s.id] || 0 })} · ${app.store.environment(s.environmentId)?.name || ''}`)))))));
}
