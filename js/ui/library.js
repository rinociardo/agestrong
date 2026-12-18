// library.js — the exercise library (FR-15): list, detail with pictures, edit.

import { h, mount } from '../dom.js';
import { t } from '../i18n.js';
import { uuid } from '../data/records.js';
import { targetText, loadText, figurePair, thumb } from './format.js';
import { cardNotes } from '../engine/safety.js';

const FILTERS = ['all', 'A', 'B', 'warmup', 'alt'];
let filter = 'all';

export async function render(app, root, params) {
  if (params[0] === 'new') return edit(app, root, null);
  if (params[0] && params[1] === 'edit') return edit(app, root, app.store.library.get(params[0]));
  if (params[0]) return detail(app, root, app.store.library.get(params[0]));
  return list(app, root);
}

function list(app, root) {
  const items = [...app.store.library.values()].filter(e => filter === 'all' || e.sessionTags.includes(filter));
  mount(root,
    h('h1', {}, t('library.title')),
    h('div', { class: 'row wrap' }, FILTERS.map(f => h('button', { class: 'chip', 'aria-pressed': f === filter ? 'true' : 'false', onclick: () => { filter = f; list(app, root); } }, t(`library.filter.${f}`)))),
    h('p', { class: 'muted small' }, t('library.count', { n: items.length })),
    h('ul', { class: 'list' }, items.map(ex => h('li', {}, h('a', { href: `#/library/${encodeURIComponent(ex.id)}` },
      thumb(app, ex),
      h('span', { class: 'grow' }, h('span', { class: 'title' }, ex.name), ' ',
        ex._origin === 'edited' ? h('span', { class: 'badge edited' }, t('library.edited')) : null,
        ex._origin === 'custom' ? h('span', { class: 'badge' }, t('library.custom')) : null,
        h('br'), h('span', { class: 'muted small' }, `${ex.sessionTags.map(s => t(`library.tag.${s}`)).join(', ')} · ${targetText(ex.target)}`)))))),
    h('div', { class: 'dock' }, h('div', { class: 'inner' }, h('button', { class: 'big', onclick: () => app.go('library/new') }, t('library.add')))));
}

function detail(app, root, ex) {
  if (!ex) return mount(root, h('p', {}, t('library.notFound')), h('a', { href: '#/library' }, t('library.back')));
  const lib = app.store.library;
  const sec = (title, ...body) => [h('h3', {}, title), ...body];
  const startLoad = ex.load ? { equipmentId: ex.load.start, also: ex.load.also || [] } : null;
  mount(root,
    h('p', {}, h('a', { href: '#/library' }, '← ', t('library.back'))),
    h('h1', {}, ex.name),
    ex._origin === 'edited' ? h('p', {}, h('span', { class: 'badge edited' }, t('library.edited'))) : null,
    figurePair(app, ex) || h('p', { class: 'muted' }, t('library.noPicture')),
    h('p', { class: 'setline' }, targetText(ex.target)),
    startLoad ? h('p', {}, t('library.startLoad'), ' ', h('strong', {}, loadText(app, startLoad, ex))) : null,
    ex.load?.bodyweightOk ? h('p', { class: 'muted small' }, ex.load.bodyweightNote || t('library.bodyweightOk')) : null,
    ...sec(t('library.cues'), h('ul', { class: 'cues' }, ex.cues.map(c => h('li', {}, c)))),
    ex.safetyNote ? h('p', { class: 'safety' }, '⚠ ', ex.safetyNote) : null,
    ...cardNotes(ex, app.store.profile).filter(() => !ex.safetyNote).map(k => h('p', { class: 'safety' }, '⚠ ', t(k))),
    ...sec(t('library.details'), h('table', { class: 'sum' }, h('tbody', {},
      row(t('library.pattern'), t(`pattern.${ex.pattern}`)),
      row(t('library.muscles'), ex.muscles.map(m => t(`muscle.${m}`)).join(', ')),
      row(t('library.needs'), [...ex.needs, ...(ex.load ? ex.load.kinds : [])].map(k => t(`kind.${k}`)).join(', ') || t('load.bodyweight')),
      row(t('library.kneeLoad'), t(`level.${ex.kneeLoad}`)),
      row(t('library.spineLoad'), t(`level.${ex.spineLoad}`)),
      ex.tempo ? row(t('library.tempo'), ex.tempo.map(p => `${p.cue} ${p.fast ? t('tempo.fast') : `${p.sec} s`}`).join(' · ')) : null,
      ex.nextStep ? row(t('library.nextStep'), ex.nextStep) : null))),
    ex.ladder?.length ? sec(t('library.ladder'), h('ol', {}, ex.ladder.map(s => h('li', {}, s.label)))) : null,
    ex.alternatives.length ? sec(t('library.alternatives'), h('ul', { class: 'list' }, ex.alternatives.map(id => lib.get(id)).filter(Boolean).map(a =>
      h('li', {}, h('a', { href: `#/library/${encodeURIComponent(a.id)}` }, thumb(app, a), h('span', { class: 'title' }, a.name)))))) : null,
    h('div', { class: 'dock' }, h('div', { class: 'inner' },
      h('button', { class: 'big', onclick: () => app.go(`library/${encodeURIComponent(ex.id)}/edit`) }, t('library.edit')))));
}
const row = (k, v) => h('tr', {}, h('th', {}, k), h('td', {}, v));

// ---------- editor: taps first; text only for names, cues and notes
function edit(app, root, ex) {
  const isNew = !ex;
  const draft = ex ? JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(ex).filter(([k]) => !k.startsWith('_'))))) : {
    id: `ex.custom-${uuid().slice(0, 8)}`, name: '', sessionTags: ['alt'], block: 'strength', pattern: 'squat', muscles: [],
    needs: [], load: null, kneeLoad: 'none', spineLoad: 'none', tags: [], target: { sets: 3, measure: 'reps', min: 10, max: 12 },
    tempo: null, cues: [''], alternatives: [], source: 'custom',
  };
  const lib = app.store.library;
  const input = (label, value, oninput, attrs = {}) => h('label', { class: 'field' }, label, h('input', { value, oninput: e => oninput(e.target.value), ...attrs }));
  const select = (label, value, options, onchange) => h('label', { class: 'field' }, label,
    h('select', { onchange: e => onchange(e.target.value) }, options.map(([v, l]) => h('option', { value: v, selected: v === value ? true : null }, l))));
  const stepper = (label, get, set, step = 1, min = 1) => h('div', {}, h('strong', {}, label), h('div', { class: 'stepper' },
    h('button', { onclick: () => { set(Math.max(min, get() - step)); redraw(); } }, '−'),
    h('div', { class: 'val' }, h('div', { class: 'num' }, String(get()))),
    h('button', { onclick: () => { set(get() + step); redraw(); } }, '+')));

  const form = h('div');
  function redraw() {
    const tg = draft.target;
    const loadKinds = ['dumbbell', 'band', 'loopBand', 'cord'];
    const items = app.store.equipment.filter(e => loadKinds.includes(e.kind));
    mount(form,
      input(t('edit.name'), draft.name, v => (draft.name = v)),
      select(t('edit.pattern'), draft.pattern, ['squat', 'hinge', 'lunge', 'push', 'pull', 'carry', 'core', 'balance', 'power', 'mobility'].map(p => [p, t(`pattern.${p}`)]), v => (draft.pattern = v)),
      h('strong', {}, t('edit.sessions')),
      h('div', { class: 'row wrap' }, ['A', 'B', 'warmup', 'alt'].map(s => h('button', {
        class: 'chip', 'aria-pressed': draft.sessionTags.includes(s) ? 'true' : 'false',
        onclick: () => { draft.sessionTags = draft.sessionTags.includes(s) ? draft.sessionTags.filter(x => x !== s) : [...draft.sessionTags, s]; if (!draft.sessionTags.length) draft.sessionTags = ['alt']; redraw(); },
      }, t(`library.tag.${s}`)))),
      h('h3', {}, t('edit.target')),
      select(t('edit.measure'), tg.measure, ['reps', 'seconds', 'metres', 'steps'].map(m => [m, t(`measure.${m}`)]), v => { tg.measure = v; redraw(); }),
      stepper(t('edit.sets'), () => tg.sets, v => (tg.sets = Math.min(6, v))),
      stepper(t('edit.min'), () => tg.min, v => { tg.min = v; if (tg.max < v) tg.max = v; }, tg.measure === 'reps' || tg.measure === 'steps' ? 1 : 5),
      stepper(t('edit.max'), () => tg.max, v => { tg.max = Math.max(v, tg.min); }, tg.measure === 'reps' || tg.measure === 'steps' ? 1 : 5),
      h('div', { class: 'row wrap' }, h('button', { class: 'chip', 'aria-pressed': tg.perSide ? 'true' : 'false', onclick: () => { tg.perSide = !tg.perSide; redraw(); } }, t('target.perSide'))),
      h('h3', {}, t('edit.load')),
      select(t('edit.startLoad'), draft.load?.start ?? '', [['', t('load.bodyweight')], ...items.map(e => [e.id, `${e.name} (${app.store.environment(e.environmentId)?.name || ''})`])], v => {
        if (!v) { draft.load = draft.load ? { ...draft.load, start: null, bodyweightOk: true } : null; }
        else { const e = app.store.equipmentById.get(v); draft.load = { kinds: [e.kind], count: draft.load?.count || (e.kind === 'dumbbell' ? 2 : 1), start: v, also: draft.load?.also || [], bodyweightOk: !!draft.load?.bodyweightOk }; }
        redraw();
      }),
      draft.load && draft.load.kinds.includes('dumbbell') ? select(t('edit.count'), String(draft.load.count), [['1', t('edit.one')], ['2', t('edit.two')]], v => (draft.load.count = Number(v))) : null,
      draft.load ? h('div', { class: 'row wrap' }, h('button', { class: 'chip', 'aria-pressed': draft.load.bodyweightOk ? 'true' : 'false', onclick: () => { draft.load.bodyweightOk = !draft.load.bodyweightOk; redraw(); } }, t('edit.bodyweightOk'))) : null,
      select(t('library.kneeLoad'), draft.kneeLoad, ['none', 'low', 'medium', 'high'].map(l => [l, t(`level.${l}`)]), v => (draft.kneeLoad = v)),
      select(t('library.spineLoad'), draft.spineLoad, ['none', 'low', 'medium', 'high'].map(l => [l, t(`level.${l}`)]), v => (draft.spineLoad = v)),
      h('label', { class: 'field' }, t('edit.cues'), h('textarea', { oninput: e => (draft.cues = e.target.value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 4)) }, draft.cues.join('\n'))),
      h('label', { class: 'field' }, t('edit.safetyNote'), h('textarea', { oninput: e => (draft.safetyNote = e.target.value.trim() || undefined) }, draft.safetyNote || '')),
      select(t('edit.picture'), draft.pictures?.pose || '', [['', t('edit.noPicture')], ...Object.keys(app.store.poses).map(p => [p, p])], v => { draft.pictures = v ? { pose: v } : undefined; }),
      h('h3', {}, t('library.alternatives')),
      h('div', { class: 'row wrap' }, [...lib.values()].filter(a => a.id !== draft.id && (a.pattern === draft.pattern || draft.alternatives.includes(a.id))).map(a =>
        h('button', { class: 'chip', 'aria-pressed': draft.alternatives.includes(a.id) ? 'true' : 'false',
          onclick: () => { draft.alternatives = draft.alternatives.includes(a.id) ? draft.alternatives.filter(x => x !== a.id) : [...draft.alternatives, a.id]; redraw(); } }, a.name))),
      !isNew && ex._origin === 'edited' ? h('p', {}, h('button', { class: 'danger', onclick: async () => {
        if (!confirm(t('edit.resetConfirm'))) return;
        await app.store.resetItem('exercise', ex.id); app.go(`library/${encodeURIComponent(ex.id)}`);
      } }, t('edit.reset'))) : null,
      !isNew ? h('p', {}, h('button', { class: 'danger ghost', onclick: async () => {
        if (!confirm(t('edit.deleteConfirm', { name: ex.name }))) return;
        await app.store.deleteItem('exercise', ex); app.go('library');
      } }, t('edit.delete'))) : null,
    );
  }
  redraw();
  mount(root,
    h('p', {}, h('a', { href: isNew ? '#/library' : `#/library/${encodeURIComponent(ex.id)}` }, '← ', t('edit.cancel'))),
    h('h1', {}, isNew ? t('library.add') : t('edit.title', { name: ex.name })),
    form,
    h('div', { class: 'dock' }, h('div', { class: 'inner' }, h('button', { class: 'primary big', onclick: async () => {
      if (!draft.name.trim()) { alert(t('edit.needName')); return; }
      if (!draft.cues.length) draft.cues = [draft.name];
      if (draft.safetyNote === undefined) delete draft.safetyNote;
      if (draft.pictures === undefined) delete draft.pictures;
      await app.store.saveItem('exercise', draft);
      app.go(`library/${encodeURIComponent(draft.id)}`);
    } }, t('edit.save')))));
}
