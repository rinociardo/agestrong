// memdb.js — in-memory stand-in for db.js, same async API. Used by the tests
// (Node has no IndexedDB) and as a fallback if IndexedDB cannot open.

import { STORES } from './stores.js';

const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export function openMemDb() {
  const data = Object.fromEntries(Object.keys(STORES).map(s => [s, new Map()]));
  const store = s => { if (!data[s]) throw new Error(`no store ${s}`); return data[s]; };
  return {
    kind: 'memory',
    async get(s, id) { return clone(store(s).get(id)); },
    async put(s, rec) { if (!rec.id) throw new Error('record without id'); store(s).set(rec.id, clone(rec)); return rec; },
    async putMany(s, recs) { for (const r of recs) store(s).set(r.id, clone(r)); },
    async getAll(s) { return [...store(s).values()].map(clone); },
    async getAllByIndex(s, index, value) { return [...store(s).values()].filter(r => r[index] === value).map(clone); },
    async count(s) { return store(s).size; },
    async clear(s) { store(s).clear(); },
    async clearAll() { for (const m of Object.values(data)) m.clear(); },
  };
}
