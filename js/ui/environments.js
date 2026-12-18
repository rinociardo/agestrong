// environments.js — environments and their equipment (FR-14).

import { h, mount } from '../dom.js';
import { t } from '../i18n.js';
import { uuid } from '../data/records.js';

const KINDS = ['dumbbell', 'band', 'loopBand', 'cord', 'mat', 'ball', 'chair', 'step', 'counter', 'dynamometer', 'scale'];

export async function render(app, root, params) {
  if (params[0]) return detail(app, root, params[0]);
  const current = await app.store.currentEnvironmentId();
  mount(root,
    h('h1', {}, t('env.title')),
    h('p', { class: 'muted' }, t('env.intro')),
    h('ul', { class: 'list' }, app.store.environments.map(e => h('li', {}, h('a', { href: `#/env/${e.id}` },
      h('span', { class: 'grow' }, h('span', { class: 'title' }, e.name), e.id === current ? h('span', { class: 'badge' }, ` ${t('env.current')}`) : null, h('br'),
        h('span', { class: 'muted small' }, t('env.itemCount', { n: app.store.equipment.filter(q => q.environmentId === e.id).length }))))))),
    h('div', { class: 'dock' }, h('div', { class: 'inner' }, h('button', { class: 'big', onclick: async () => {
      const name = prompt(t('env.newName'));
      if (!name || !name.trim()) return;
      const id = `env.${uuid().slice(0, 8)}`;
      await app.store.saveItem('environment', { id, name: name.trim(), isDefault: false });
      app.go(`env/${id}`);
    } }, t('env.add')))));
}

async function detail(app, root, id) {
  const { store } = app;
  const env = store.environment(id);
  if (!env) return mount(root, h('p', {}, t('env.notFound')), h('a', { href: '#/env' }, t('env.back')));
  const current = await store.currentEnvironmentId();
  const items = store.equipment.filter(e => e.environmentId === id).sort((a, b) => a.kind.localeCompare(b.kind) || (a.order ?? 0) - (b.order ?? 0));

  mount(root,
    h('p', {}, h('a', { href: '#/env' }, '← ', t('env.all'))),
    h('h1', {}, env.name),
    env.note ? h('p', { class: 'muted' }, env.note) : null,
    h('p', { class: 'small muted' }, t('env.homeItems', { items: store.homeItems.map(k => t(`kind.${k}`)).join(', ') })),
    h('div', { class: 'row wrap' },
      id !== current ? h('button', { class: 'primary', onclick: async () => { await store.setSetting('environmentId', id); app.render(); } }, t('env.useHere')) : h('span', { class: 'badge' }, t('env.current')),
      h('button', { onclick: async () => {
        const name = prompt(t('env.rename'), env.name);
        if (!name || !name.trim()) return;
        await store.saveItem('environment', { ...env, name: name.trim() }); app.render();
      } }, t('env.renameBtn'))),
    h('h2', {}, t('env.equipment')),
    items.length ? null : h('p', { class: 'muted' }, t('env.none')),
    h('ul', { class: 'list' }, items.map(e => h('li', {}, h('div', { class: 'row', style: { minHeight: '64px' } },
      h('span', { class: 'grow' }, h('span', { class: 'title', style: { textDecoration: e.available === false ? 'line-through' : '' } }, e.name), h('br'),
        h('span', { class: 'muted small' }, t(`kind.${e.kind}`), e._origin === 'custom' ? ` · ${t('library.custom')}` : '')),
      h('button', { class: 'chip', 'aria-pressed': e.available === false ? 'false' : 'true', onclick: async () => {
        await store.saveItem('equipment', { ...e, available: e.available === false }); app.render();
      } }, e.available === false ? t('env.away') : t('env.here')),
      h('button', { class: 'icon-btn danger', 'aria-label': t('env.remove'), onclick: async () => {
        if (!confirm(t('env.removeConfirm', { name: e.name }))) return;
        await store.deleteItem('equipment', e); app.render();
      } }, '✕'))))),
    h('h2', {}, t('env.addItem')),
    addForm(app, id),
    store.environments.length > 1 && !env.isDefault ? h('p', {}, h('button', { class: 'danger ghost', onclick: async () => {
      if (!confirm(t('env.deleteConfirm', { name: env.name }))) return;
      if (current === id) await store.setSetting('environmentId', null);
      await store.deleteItem('environment', env); app.go('env');
    } }, t('env.delete'))) : null,
  );
}

function addForm(app, envId) {
  const d = { kind: 'band', name: '', lb: '' };
  const box = h('div', { class: 'card' });
  const draw = () => mount(box,
    h('div', { class: 'row wrap' }, KINDS.map(k => h('button', { class: 'chip', 'aria-pressed': d.kind === k ? 'true' : 'false', onclick: () => { d.kind = k; draw(); } }, t(`kind.${k}`)))),
    h('label', { class: 'field' }, t('env.itemName'), h('input', { value: d.name, oninput: e => (d.name = e.target.value) })),
    ['dumbbell', 'cord'].includes(d.kind) ? h('label', { class: 'field' }, t('env.itemLb'), h('input', { value: d.lb, inputmode: 'decimal', oninput: e => (d.lb = e.target.value) })) : null,
    h('button', { class: 'primary', onclick: async () => {
      const lb = parseFloat(d.lb);
      const name = d.name.trim() || (Number.isFinite(lb) ? `${t(`kind.${d.kind}`)} ${lb} lb` : t(`kind.${d.kind}`));
      const same = app.store.equipment.filter(e => e.environmentId === envId && e.kind === d.kind);
      const item = { id: `eq.${uuid().slice(0, 8)}`, name, environmentId: envId, kind: d.kind, order: same.length + 1 };
      if (d.kind === 'dumbbell') item.count = 2;
      if (Number.isFinite(lb)) item.resistance = { lb };
      else if (['band', 'loopBand'].includes(d.kind)) item.resistance = { label: name };
      await app.store.saveItem('equipment', item); app.render();
    } }, t('env.addItemBtn')));
  draw();
  return box;
}
