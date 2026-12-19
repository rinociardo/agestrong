// settings.js — profile, units, sound, backup and export (FR-17), restore,
// storage status, version.

import { h, mount } from '../dom.js';
import { t } from '../i18n.js';
import { exportAll, logRows, toCsv } from '../data/export.js';
import { checkExport, applyImport } from '../data/import.js';
import { localDate } from '../data/store.js';
import * as audio from '../audio.js';
import * as wake from '../wakelock.js';
import { fmtDate } from './format.js';
import { markData } from '../app.js';

/** Hand a file to the user: the share sheet where it exists (iPhone, iPad), else a download. */
export async function saveFile(name, text, type) {
  const blob = new Blob([text], { type });
  const file = new File([blob], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return 'downloaded';
}

export async function saveBackup(app) {
  const json = await exportAll(app.store.records, { appVersion: app.version });
  const r = await saveFile(`agestrong-${localDate()}.json`, JSON.stringify(json), 'application/json');
  if (r !== 'cancelled') { await app.store.setSetting('lastBackup', new Date().toISOString()); }
  return r;
}

export async function saveCsv(app) {
  const { store } = app;
  const rows = logRows({
    sessions: await store.sessions(), setLogs: await store.setLogs(),
    results: await store.records.all('exerciseResult'), library: store.library, equipmentById: store.equipmentById, t,
  });
  return saveFile(`agestrong-log-${localDate()}.csv`, toCsv(rows), 'text/csv');
}

export async function render(app, root) {
  const { store } = app;
  const p = store.profile;
  const lastBackup = await store.setting('lastBackup', null);
  const mode = audio.getMode();
  let estimate = null;
  try { estimate = await navigator.storage?.estimate?.(); } catch {}
  const msg = h('div');

  const seg = (options, current, onpick) => h('div', { class: 'seg' }, options.map(([v, label]) =>
    h('button', { 'aria-pressed': v === current ? 'true' : 'false', onclick: () => onpick(v) }, label)));

  mount(root,
    h('h1', {}, t('settings.title')),
    msg,

    h('h2', {}, t('settings.backup')),
    h('p', {}, lastBackup ? t('settings.lastBackup', { date: fmtDate(lastBackup.slice(0, 10)) }) : t('backup.never')),
    h('p', { class: 'small muted' }, t('settings.backupWhere')),
    h('div', { style: { display: 'grid', gap: '.6rem' } },
      h('button', { class: 'primary big', onclick: async () => { await saveBackup(app); app.render(); } }, '💾 ', t('backup.save')),
      h('button', { class: 'big', onclick: () => saveCsv(app) }, '📄 ', t('settings.exportCsv')),
      h('label', { class: 'btn big', style: { position: 'relative' } }, '⤴ ', t('settings.restore'),
        h('input', { type: 'file', accept: 'application/json,.json', style: { position: 'absolute', inset: 0, opacity: 0 }, onchange: e => restore(app, e.target.files[0], msg) }))),

    h('h2', {}, t('settings.where')),
    h('p', {}, h('a', { href: '#/env' }, t('settings.environments'))),

    h('h2', {}, t('settings.sound')),
    seg([['voice', t('cue.voice')], ['beep', t('cue.beep')], ['off', t('cue.off')]], mode, async v => { audio.setMode(v); audio.unlock(); audio.sample(t(`cue.${v}`)); await store.setSetting('cueMode', v); app.render(); }),
    h('p', {}, h('button', { onclick: () => { audio.unlock(); audio.alarm(t('cue.testPhrase')); } }, '🔊 ', t('settings.testSound'))),
    h('p', { class: 'small muted' }, t('settings.soundHelp')),

    h('h2', {}, t('settings.units')),
    seg([['lb', 'lb'], ['kg', 'kg']], p.units?.load || 'lb', async v => { await store.updateProfile({ units: { ...p.units, load: v } }); app.render(); }),
    h('p', { class: 'small muted' }, t('settings.unitsHelp')),

    h('h2', {}, t('settings.profile')),
    h('label', { class: 'field' }, t('settings.name'), h('input', { value: p.displayName || '', onchange: async e => { await store.updateProfile({ displayName: e.target.value.trim() }); } })),
    h('p', { class: 'small muted' }, t('settings.profileLater')),
    h('h3', {}, t('settings.protections')),
    ...['kneeProtection', 'backProtection'].map(g => h('p', {}, h('button', {
      class: 'chip', 'aria-pressed': (p.conditions || []).includes(g) ? 'true' : 'false',
      onclick: async () => {
        const on = (p.conditions || []).includes(g);
        if (on && !confirm(t('settings.protectionOffConfirm'))) return;
        await store.updateProfile({ conditions: on ? p.conditions.filter(x => x !== g) : [...(p.conditions || []), g] }); app.render();
      },
    }, t(`protection.${g}`)))),

    h('h2', {}, t('settings.device')),
    h('table', { class: 'sum' }, h('tbody', {},
      row(t('settings.installed'), app.standalone() ? t('yes') : t('settings.notInstalled')),
      row(t('settings.persisted'), app.persisted === true ? t('yes') : app.persisted === false ? t('settings.notPersisted') : t('settings.unknown')),
      row(t('settings.storage'), app.storageMode === 'memory' ? t('app.memoryOnly') : estimate ? `${(estimate.usage / 1048576).toFixed(1)} MB` : '—'),
      row(t('settings.wakeLock'), t(`wake.${wake.status()}`)),
      row(t('settings.version'), `${app.version}`),
      row(t('settings.deviceId'), store.records.deviceId.slice(0, 8)))),
    h('p', {}, h('a', { href: './tests/tests.html' }, t('settings.tests'))),
  );
}
const row = (k, v) => h('tr', {}, h('th', {}, k), h('td', {}, v));

async function restore(app, file, msg) {
  if (!file) return;
  let json;
  try { json = JSON.parse(await file.text()); }
  catch { mount(msg, h('div', { class: 'notice error' }, t('restore.notJson'))); return; }
  const schema = await (await fetch('./schemas/records.schema.json')).json();
  const r = checkExport(json, schema);
  if (!r.ok) { mount(msg, h('div', { class: 'notice error' }, t('restore.invalid'), ' ', r.errors.join('; '))); return; }
  const sessions = r.counts.session || 0, sets = r.counts.setLog || 0;
  if (!confirm(t('restore.confirm', { date: fmtDate(json.exportedAt.slice(0, 10)), sessions, sets }))) return;
  await applyImport(app.store.records, json);
  await app.store.refresh();
  app.dataCleared = false;
  markData(sessions);
  mount(msg, h('div', { class: 'notice ok' }, t('restore.done', { sessions, sets })));
  setTimeout(() => app.go('history'), 1200);
}
