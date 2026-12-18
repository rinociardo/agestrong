// import.js — restore from a JSON export (FR-17). It replaces this device's
// training data (after the user confirms); device settings stay.

import { validate, describe } from './validate.js';
import { SYNCED_TYPES } from './stores.js';

const TYPED = ['session', 'setLog', 'exerciseResult'];

/** Check an export. → { ok, errors: [string], counts: {type: n} } */
export function checkExport(json, schema) {
  const errors = [];
  const top = validate(schema, json);
  if (top.length) return { ok: false, errors: [describe(top)], counts: {} };
  const counts = {};
  json.records.forEach((r, i) => {
    counts[r.type] = (counts[r.type] || 0) + 1;
    if (TYPED.includes(r.type)) {
      const e = validate({ $ref: `#/$defs/${r.type}` }, r, schema, `records[${i}]`);
      if (e.length) errors.push(describe(e, 2));
    }
  });
  return { ok: errors.length === 0, errors: errors.slice(0, 5), counts };
}

/** Replace all training data with the export's records. */
export async function applyImport(records, json) {
  for (const type of SYNCED_TYPES) await records.backend.clear(type);
  for (const r of json.records) await records.putRaw(r);
  const profiles = json.records.filter(r => r.type === 'profile' && !r.deleted);
  if (profiles.length === 1) await records.adoptProfileId(profiles[0].id);
  await records.saveMeta();
}
