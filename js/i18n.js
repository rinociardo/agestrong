// i18n.js — every user-facing string comes from i18n/<lang>.json (FR-18).
// t(key) or t(key, {n: 2, total: 3}): {name} placeholders are filled in.
// Library content (exercise names, cues) lives in data/exercises.json instead.

let strings = {};
let lang = 'en';

export function setStrings(obj, language = 'en') { strings = obj; lang = language; }
export function language() { return lang; }

export async function loadStrings(language = 'en', base = './') {
  const res = await fetch(`${base}i18n/${language}.json`);
  setStrings(await res.json(), language);
}

export function has(key) { return Object.prototype.hasOwnProperty.call(strings, key); }

export function t(key, params) {
  let s = has(key) ? strings[key] : key;
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m));
  return s;
}

/** Plural helper: key.one / key.other */
export function tn(key, n, params = {}) {
  return t(`${key}.${n === 1 ? 'one' : 'other'}`, { n, ...params });
}
