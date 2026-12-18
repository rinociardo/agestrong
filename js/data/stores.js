// stores.js — the IndexedDB layout, shared by db.js (browser) and memdb.js (tests).
// One object store per record type, keyed by id. All Phase 1–4 stores exist from
// version 1, so later phases add data, not migrations.

export const DB_NAME = 'agestrong';
export const DB_VERSION = 1;

export const STORES = {
  // synced records (Phase 4): every one carries the sync fields of records.js
  exercise:        ['updatedAt'],
  equipment:       ['updatedAt', 'environmentId'],
  environment:     ['updatedAt'],
  session:         ['updatedAt', 'localDate'],
  setLog:          ['updatedAt', 'sessionId', 'exerciseId'],
  exerciseResult:  ['updatedAt', 'sessionId', 'exerciseId'],
  checkIn:         ['updatedAt', 'localDate'],          // Phase 2
  activity:        ['updatedAt', 'localDate'],          // Phase 2
  bodyMeasurement: ['updatedAt', 'localDate'],          // Phase 3
  testResult:      ['updatedAt', 'localDate'],          // Phase 3
  profile:         ['updatedAt'],
  // device-local, never synced
  settings:        [],
  meta:            [],
};

export const SYNCED_TYPES = Object.keys(STORES).filter(s => s !== 'settings' && s !== 'meta');
