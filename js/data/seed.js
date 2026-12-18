// seed.js — loads the data files (data/*.json), checks each against its schema
// (schemas/*.schema.json), keeps the last valid copy, and lays the user's own
// records over the built-in ones (architecture §4.4, §5.2).

import { validate, describe } from './validate.js';

export const FILES = ['exercises', 'sessions', 'environments', 'equipment', 'poses'];

/** Validate one file. → { ok, errors: [string] } */
export function checkFile(name, json, schema) {
  const errs = validate(schema, json);
  return { ok: errs.length === 0, errors: errs.length ? [`${name}.json: ${describe(errs)}`] : [] };
}

/**
 * Cross-references JSON Schema cannot express: alternatives, ladder steps,
 * start loads, poses, template items and equipment environments must exist.
 * → [string]
 */
export function checkRefs({ exercises, sessions, environments, equipment, poses }) {
  const errs = [];
  const ex = new Map(exercises.items.map(e => [e.id, e]));
  const eq = new Map(equipment.items.map(e => [e.id, e]));
  const envs = new Set(environments.items.map(e => e.id));
  const ids = new Set();
  for (const e of exercises.items) {
    if (ids.has(e.id)) errs.push(`exercise ${e.id}: duplicate id`); ids.add(e.id);
    for (const a of e.alternatives) if (!ex.has(a)) errs.push(`exercise ${e.id}: alternative ${a} not found`);
    if (e.load?.start && !eq.has(e.load.start)) errs.push(`exercise ${e.id}: start load ${e.load.start} not found`);
    for (const a of e.load?.also || []) if (!eq.has(a)) errs.push(`exercise ${e.id}: ${a} not found`);
    for (const s of e.ladder || []) {
      if (s.equipmentId && !eq.has(s.equipmentId)) errs.push(`exercise ${e.id}: ladder ${s.equipmentId} not found`);
      if (s.exerciseId && !ex.has(s.exerciseId)) errs.push(`exercise ${e.id}: ladder ${s.exerciseId} not found`);
    }
    if (e.pictures && !poses.poses[e.pictures.pose]) errs.push(`exercise ${e.id}: pose ${e.pictures.pose} not found`);
    if (e.target.min > e.target.max) errs.push(`exercise ${e.id}: target min above max`);
  }
  for (const id of sessions.warmup.items) if (!ex.has(id)) errs.push(`warm-up: ${id} not found`);
  for (const [k, tpl] of Object.entries(sessions.templates))
    for (const b of tpl.blocks) for (const id of b.items) if (!ex.has(id)) errs.push(`template ${k}: ${id} not found`);
  for (const e of equipment.items) if (!envs.has(e.environmentId)) errs.push(`equipment ${e.id}: environment ${e.environmentId} not found`);
  return errs;
}

/**
 * Load every data file. fetchJson(path) → parsed JSON (throws on failure).
 * backend: db.js/memdb.js, for the last valid copies (meta store).
 * → { data, errors: [string], fallbacks: [name] }
 */
export async function loadSeed({ fetchJson, backend }) {
  const data = {}, errors = [], fallbacks = [];
  for (const name of FILES) {
    let json = null, schema = null;
    try {
      [json, schema] = await Promise.all([fetchJson(`data/${name}.json`), fetchJson(`schemas/${name}.schema.json`)]);
      const r = checkFile(name, json, schema);
      if (!r.ok) { errors.push(...r.errors); json = null; }
    } catch (e) {
      errors.push(`${name}.json: ${e.message}`);
      json = null;
    }
    if (json) {
      data[name] = json;
      await backend.put('meta', { id: `lastValid:${name}`, json });
    } else {
      const prev = await backend.get('meta', `lastValid:${name}`);
      if (!prev) throw new Error(`${name}.json is invalid and there is no earlier copy: ${errors.join('; ')}`);
      data[name] = prev.json;
      fallbacks.push(name);
    }
  }
  errors.push(...checkRefs(data).map(e => `check: ${e}`));
  return { data, errors, fallbacks };
}

const SYNC = ['type', 'createdAt', 'updatedAt', 'deleted', 'deviceId', 'profileId', 'v'];
export function stripSync(rec) {
  const o = { ...rec };
  for (const k of SYNC) delete o[k];
  return o;
}

/**
 * Seed items + user records → one list. A user record with a seed id replaces
 * that item ('edited'); a deleted user record hides it; others are 'custom'.
 * Each item gets _origin: 'seed' | 'edited' | 'custom', and _record for user ones.
 */
export function overlay(seedItems, userRecords) {
  const byId = new Map(userRecords.map(r => [r.id, r]));
  const out = [];
  for (const s of seedItems) {
    const u = byId.get(s.id);
    if (!u) out.push({ ...s, _origin: 'seed' });
    else if (!u.deleted) out.push({ ...stripSync(u), _origin: 'edited', _record: u, _seed: s });
    byId.delete(s.id);
  }
  for (const u of byId.values()) if (!u.deleted) out.push({ ...stripSync(u), _origin: 'custom', _record: u });
  return out;
}
