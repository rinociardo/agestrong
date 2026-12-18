// store.js — the app's single source of data for the screens: seed data with
// the user's edits laid over it, and the training records. Screens read from
// here and write through here; nothing else touches records.js.

import { openRecords } from './records.js';
import { loadSeed, overlay } from './seed.js';
import { DEFAULT_CONDITIONS } from '../engine/safety.js';

export function localDate(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function timeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

export async function openStore({ backend, fetchJson, now }) {
  const records = await openRecords(backend, { now });
  const seed = await loadSeed({ fetchJson, backend });
  const s = {
    backend, records, seed,
    data: seed.data,
    errors: seed.errors,
    library: new Map(),
    equipment: [],
    equipmentById: new Map(),
    environments: [],
    poses: seed.data.poses.poses,
    templates: seed.data.sessions,
    homeItems: seed.data.environments.homeItems,
    profile: null,

    async refresh() {
      const [ex, eq, env, prof] = await Promise.all([
        records.all('exercise', { includeDeleted: true }),
        records.all('equipment', { includeDeleted: true }),
        records.all('environment', { includeDeleted: true }),
        records.all('profile'),
      ]);
      s.library = new Map(overlay(s.data.exercises.items, ex).map(e => [e.id, e]));
      s.equipment = overlay(s.data.equipment.items, eq);
      s.equipmentById = new Map(s.equipment.map(e => [e.id, e]));
      s.environments = overlay(s.data.environments.items, env);
      s.profile = prof.find(p => p.id === records.profileId) || null;
    },

    // ---------- profile and settings
    async ensureProfile() {
      if (s.profile) return s.profile;
      s.profile = await records.create('profile', {
        id: records.profileId, displayName: '', birthYear: null, heightCm: null, sex: null,
        conditions: [...DEFAULT_CONDITIONS], units: { load: 'lb', body: 'kg' }, language: 'en',
      });
      return s.profile;
    },
    async updateProfile(changes) { s.profile = await records.update(s.profile, changes); return s.profile; },
    setting: (k, d) => records.getSetting(k, d),
    setSetting: (k, v) => records.setSetting(k, v),

    // ---------- environments
    async currentEnvironmentId() {
      const id = await records.getSetting('environmentId', null);
      if (id && s.environments.some(e => e.id === id)) return id;
      return (s.environments.find(e => e.isDefault) || s.environments[0]).id;
    },
    environment: id => s.environments.find(e => e.id === id),

    /** Save an edited or new seed-type item (exercise, equipment, environment). */
    async saveItem(type, item) {
      const fields = Object.fromEntries(Object.entries(item).filter(([k]) => !k.startsWith('_')));
      const existing = await records.get(type, item.id, { includeDeleted: true });
      if (existing) await records.update(existing, { ...stripMeta(fields), deleted: false });
      else await records.create(type, stripMeta(fields));
      await s.refresh();
    },
    async deleteItem(type, item) {
      const existing = await records.get(type, item.id, { includeDeleted: true });
      if (existing) await records.update(existing, { deleted: true });
      else await records.create(type, { ...stripMeta(Object.fromEntries(Object.entries(item).filter(([k]) => !k.startsWith('_')))), id: item.id }).then(r => records.remove(r));
      await s.refresh();
    },
    /** Back to the built-in version: tombstone the user's copy. */
    async resetItem(type, id) {
      const existing = await records.get(type, id);
      if (existing) await records.remove(existing);
      await s.refresh();
    },

    // ---------- sessions and logs
    sessions: () => records.all('session'),
    session: id => records.get('session', id),
    setLogs: () => records.all('setLog'),
    setLogsFor: id => records.byIndex('setLog', 'sessionId', id),
    resultsFor: id => records.byIndex('exerciseResult', 'sessionId', id),
    async setCountBySession() {
      const out = {};
      for (const l of await records.all('setLog')) out[l.sessionId] = (out[l.sessionId] || 0) + 1;
      return out;
    },
  };
  await s.refresh();
  await s.ensureProfile();
  return s;
}

function stripMeta(fields) {
  const o = { ...fields };
  for (const k of ['type', 'createdAt', 'updatedAt', 'deleted', 'deviceId', 'v']) delete o[k];
  return o;
}
