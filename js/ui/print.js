// print.js — a session as a printable sheet, like the paper plan (FR-17):
// the planned session (#/print/A, #/print/B) with empty boxes to fill in, or a
// finished session (#/print/<id>) with what was logged.

import { h, mount, svg } from '../dom.js';
import { t } from '../i18n.js';
import { buildPlan } from '../engine/session.js';
import { render as renderFig, poseFor } from '../figure.js';
import { targetText, loadText, fmtDate } from './format.js';

export async function render(app, root, params) {
  const { store } = app;
  const key = params[0] || 'A';
  let title, date, envId, items, warmup, logs = [], results = [];
  if (key === 'A' || key === 'B') {
    envId = await store.currentEnvironmentId();
    const sessions = await store.sessions();
    const plan = buildPlan({ type: key, templates: store.templates, library: store.library, envId, equipment: store.equipment,
      homeItems: store.homeItems, profile: store.profile, setLogs: await store.setLogs(), sessionsById: new Map(sessions.map(s => [s.id, s])), t });
    title = plan.name; date = ''; items = plan.items; warmup = plan.warmup;
  } else {
    const s = await store.records.get('session', key);
    if (!s) return mount(root, h('p', {}, t('summary.notFound')));
    title = t(`session.name.${s.sessionType}`); date = fmtDate(s.localDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    envId = s.environmentId; items = s.planned; warmup = s.warmup || [];
    logs = await store.setLogsFor(s.id);
    results = await store.resultsFor(s.id);
  }
  const env = store.environment(envId);
  const pics = ex => { const p = poseFor(ex, store.poses); return p ? h('div', { class: 'thumbs' }, svg(renderFig(p.start, { hideLoad: !!ex.pictures.hideLoad })), svg(renderFig(p.end, { hideLoad: !!ex.pictures.hideLoad }))) : null; };
  const maxSets = Math.max(3, ...items.map(p => p.target.sets));
  // a finished session shows what was logged: the load used and the difficulty
  const usedLoad = p => { const l = logs.find(x => x.planIndex === items.indexOf(p)); return l ? (l.load?.none ? null : l.load) : p.load; };
  const difficulty = p => { const r = results.find(x => x.planIndex === items.indexOf(p)); return r?.difficulty != null ? String(r.difficulty) : ''; };
  const cell = (p, n) => {
    if (n > p.target.sets) return h('td', { class: 'fill', style: { background: '#eee' } });
    const l = logs.find(x => x.planIndex === items.indexOf(p) && x.setNo === n);
    return h('td', { class: 'fill' }, l ? String(l.value) : '');
  };

  mount(root,
    h('div', { class: 'no-print row wrap', style: { marginBottom: '1rem' } },
      h('button', { class: 'primary', onclick: () => window.print() }, '🖨 ', t('print.print')),
      h('button', { onclick: () => history.back() }, t('print.back'))),
    h('div', { class: 'sheet' },
      h('h1', {}, `AgeStrong · ${title}`),
      h('p', {}, [date || t('print.date'), env ? env.name : ''].filter(Boolean).join(' · ')),
      h('p', {}, h('strong', {}, t('session.warmup')), ': ', warmup.map(w => store.library.get(w.exerciseId)?.name).join(' · ')),
      h('table', {},
        h('thead', {}, h('tr', {},
          h('th', { class: 'c-ex' }, t('print.exercise')), h('th', { class: 'c-pic' }), h('th', { class: 'c-target' }, t('print.target')), h('th', { class: 'c-load' }, t('print.load')),
          ...Array.from({ length: maxSets }, (_, i) => h('th', { class: 'fill' }, t('print.set', { n: i + 1 }))),
          h('th', { class: 'fill' }, t('print.difficulty')), h('th', { class: 'c-cues' }, t('print.keyPoints')))),
        h('tbody', {}, items.map(p => {
          const ex = store.library.get(p.exerciseId);
          return h('tr', {},
            h('td', {}, h('div', { class: 'block-label' }, p.blockLabel), h('strong', {}, ex.name)), h('td', {}, pics(ex)),
            h('td', {}, targetText(p.target)), h('td', {}, (() => { const l = usedLoad(p); return l ? loadText(app, l, ex) : '—'; })()),
            ...Array.from({ length: maxSets }, (_, i) => cell(p, i + 1)),
            h('td', { class: 'fill' }, difficulty(p)), h('td', { class: 'small' }, ex.cues.slice(0, 2).join('. ')));
        }))),
      h('p', { class: 'small' }, t('print.footer'))));
}
