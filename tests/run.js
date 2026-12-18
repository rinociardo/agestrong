// node tests/run.js — headless test run, exits non-zero on failure.
// Adds checks that need the file system: the offline cache lists every shipped
// file, every string key used in the code exists, and no personal data has
// slipped into a tracked file.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { summary } from './tests.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const loadJson = (p, as) => (as === 'text' ? read(p) : JSON.parse(read(p)));
const walk = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true })
  .flatMap(d => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));

const extra = [
  { name: 'sw.js caches every shipped file (bump CACHE when they change)', fn: () => {
    const sw = read('sw.js');
    const shipped = [...walk('js'), ...walk('data'), ...walk('schemas'), ...walk('i18n'), ...walk('icons'), 'styles.css', 'manifest.webmanifest'];
    const missing = shipped.filter(f => !sw.includes(`'./${f.split(path.sep).join('/')}'`));
    if (missing.length) throw new Error(`not in SHELL: ${missing.join(', ')}`);
    const listed = [...sw.matchAll(/'\.\/([^']+)'/g)].map(m => m[1]).filter(Boolean);
    const gone = listed.filter(f => !fs.existsSync(path.join(root, f)));
    if (gone.length) throw new Error(`in SHELL but missing: ${gone.join(', ')}`);
  } },
  { name: 'every t(\'key\') used in the code exists in i18n/en.json', fn: () => {
    const en = loadJson('i18n/en.json');
    const keys = new Set();
    for (const f of walk('js')) for (const m of read(f).matchAll(/\bt\('([a-zA-Z0-9_.]+)'/g)) keys.add(m[1]);
    for (const m of read('js/engine/safety.js').matchAll(/'(safety\.[a-zA-Z]+)'/g)) keys.add(m[1]);
    const missing = [...keys].filter(k => !(k in en));
    if (missing.length) throw new Error(missing.join(', '));
  } },
  { name: 'no personal data in tracked files', fn: () => {
    let files = [];
    try { files = execSync('git ls-files --cached --others --exclude-standard', { cwd: root }).toString().trim().split('\n'); } catch { return; }
    const bad = [/\b93\.2\b/, /\b44\.0\b/, /\b39\.7\b/, /cruciate/i, /\bACL\b/, /menisc/i, /arthritis/i, /rino\.ciardo@/i, /\brino@pop-os\b/];
    const hits = [];
    for (const f of files.filter(Boolean)) {
      if (!fs.existsSync(path.join(root, f)) || /\.(png|jpg)$/.test(f) || f === 'tests/run.js') continue;
      const text = read(f);
      for (const re of bad) if (re.test(text)) hits.push(`${f}: ${re}`);
    }
    if (hits.length) throw new Error(hits.join('; '));
  } },
];

// a private test file (gitignored) may add checks on real numbers
let privateTests = [];
if (fs.existsSync(path.join(root, 'tests/private/private.test.js'))) {
  privateTests = (await import('./private/private.test.js')).tests || [];
}

const s = await summary(loadJson, [...extra, ...privateTests]);
for (const r of s.results) console.log(`${r.ok ? '  ok  ' : ' FAIL '} ${r.name}${r.ok ? '' : `\n         ${r.msg}`}`);
console.log(`\n${s.pass}/${s.total} passed`);
process.exit(s.fail ? 1 : 0);
