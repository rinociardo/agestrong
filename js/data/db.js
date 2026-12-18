// db.js — IndexedDB wrapper. Every write is its own transaction and resolves
// only when the transaction has committed, so a logged set is on disk before
// the UI moves on (NFR-2). Same API as memdb.js.

import { DB_NAME, DB_VERSION, STORES } from './stores.js';

function req(r) {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}
function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
  });
}

export function openDb(name = DB_NAME) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(name, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      for (const [s, indexes] of Object.entries(STORES)) {
        const os = db.objectStoreNames.contains(s) ? open.transaction.objectStore(s) : db.createObjectStore(s, { keyPath: 'id' });
        for (const ix of indexes) if (!os.indexNames.contains(ix)) os.createIndex(ix, ix);
      }
    };
    open.onblocked = () => reject(new Error('database blocked by another tab'));
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(wrap(open.result));
  });
}

function wrap(db) {
  const ro = s => db.transaction(s, 'readonly').objectStore(s);
  return {
    kind: 'indexeddb',
    async get(s, id) { return req(ro(s).get(id)); },
    async put(s, rec) {
      if (!rec.id) throw new Error('record without id');
      const tx = db.transaction(s, 'readwrite'); tx.objectStore(s).put(rec); await done(tx); return rec;
    },
    async putMany(s, recs) {
      const tx = db.transaction(s, 'readwrite'); const os = tx.objectStore(s);
      for (const r of recs) os.put(r);
      await done(tx);
    },
    async getAll(s) { return req(ro(s).getAll()); },
    async getAllByIndex(s, index, value) { return req(ro(s).index(index).getAll(value)); },
    async count(s) { return req(ro(s).count()); },
    async clear(s) { const tx = db.transaction(s, 'readwrite'); tx.objectStore(s).clear(); await done(tx); },
    async clearAll() {
      const names = [...db.objectStoreNames];
      const tx = db.transaction(names, 'readwrite');
      for (const n of names) tx.objectStore(n).clear();
      await done(tx);
    },
  };
}
