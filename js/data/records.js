// records.js — the only way records are written. Every synced record carries:
//   id, type, createdAt, updatedAt (HLC stamp), deleted, deviceId, profileId, v
// so Phase 4 sync needs no change to stored data (architecture §4.1).
// Deleting sets deleted: true (a tombstone); nothing synced is ever removed.

import { makeClock, tick, observe, randomHex128 } from '../sync/hlc.js';
import { SYNCED_TYPES } from './stores.js';

export const RECORD_VERSION = 1;
const SYNC_FIELDS = ['id', 'type', 'createdAt', 'updatedAt', 'deleted', 'deviceId', 'profileId', 'v'];

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const h = randomHex128();   // RFC 4122 v4 layout from random bits
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${'89ab'[parseInt(h[16], 16) & 3]}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * openRecords(backend, { now }) → API over a db.js/memdb.js backend.
 * `now` is injectable for tests (returns ms since epoch).
 */
export async function openRecords(backend, { now = () => Date.now() } = {}) {
  let meta = await backend.get('meta', 'device');
  if (!meta) {
    meta = { id: 'device', deviceId: randomHex128(), profileId: uuid(), clockMs: 0, clockN: 0, createdAt: new Date(now()).toISOString() };
    await backend.put('meta', meta);
  }
  const clock = makeClock(meta.deviceId, meta.clockMs, meta.clockN);

  async function stamp() {
    const s = tick(clock, now());
    meta.clockMs = clock.ms; meta.clockN = clock.n;
    await backend.put('meta', meta);   // the clock survives restarts and clock changes
    return s;
  }
  function checkType(type) { if (!SYNCED_TYPES.includes(type)) throw new Error(`not a synced type: ${type}`); }

  const api = {
    backend,
    deviceId: meta.deviceId,
    get profileId() { return meta.profileId; },
    clock,

    /** Create a record. `fields.id` may be given (seed overrides keep the seed id). */
    async create(type, fields = {}) {
      checkType(type);
      for (const f of ['type', 'createdAt', 'updatedAt', 'deleted', 'deviceId', 'v'])
        if (f in fields) throw new Error(`create(): ${f} is set by records.js`);
      const rec = {
        ...fields,
        id: fields.id || uuid(),
        type,
        createdAt: new Date(now()).toISOString(),
        updatedAt: await stamp(),
        deleted: false,
        deviceId: meta.deviceId,
        profileId: fields.profileId || meta.profileId,
        v: RECORD_VERSION,
      };
      await backend.put(type, rec);
      return rec;
    },

    /** Change fields of an existing record; sync fields cannot be changed here. */
    async update(rec, changes) {
      checkType(rec.type);
      for (const f of SYNC_FIELDS) if (f in changes && f !== 'deleted') throw new Error(`update(): ${f} is set by records.js`);
      const next = { ...rec, ...changes, updatedAt: await stamp(), deviceId: meta.deviceId };
      await backend.put(rec.type, next);
      return next;
    },

    /** Tombstone. */
    async remove(rec) { return api.update(rec, { deleted: true }); },

    /** Write a record exactly as given (import, sync). Advances the clock past it. */
    async putRaw(rec) {
      checkType(rec.type);
      for (const f of SYNC_FIELDS) if (!(f in rec)) throw new Error(`putRaw(): missing ${f}`);
      observe(clock, rec.updatedAt);
      meta.clockMs = clock.ms; meta.clockN = clock.n;
      await backend.put(rec.type, rec);
      return rec;
    },

    async get(type, id, { includeDeleted = false } = {}) {
      const r = await backend.get(type, id);
      return r && (includeDeleted || !r.deleted) ? r : undefined;
    },
    async all(type, { includeDeleted = false } = {}) {
      const rs = await backend.getAll(type);
      return includeDeleted ? rs : rs.filter(r => !r.deleted);
    },
    async byIndex(type, index, value, { includeDeleted = false } = {}) {
      const rs = await backend.getAllByIndex(type, index, value);
      return includeDeleted ? rs : rs.filter(r => !r.deleted);
    },

    // device-local settings: plain key/value, not synced
    async getSetting(key, fallback) { const r = await backend.get('settings', key); return r ? r.value : fallback; },
    async setSetting(key, value) { await backend.put('settings', { id: key, value }); },
    async saveMeta() { await backend.put('meta', meta); },
    /** After restoring another device's export: adopt its profile id. */
    async adoptProfileId(id) { meta.profileId = id; await backend.put('meta', meta); },
  };
  return api;
}
