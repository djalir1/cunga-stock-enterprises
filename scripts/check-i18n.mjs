// Fails (exit 1) when an English text is empty, or when a translation (rw) has keys English doesn't,
// an empty value, or different {placeholders}. Missing translations are reported as coverage, not errors:
// Enterprise ships English first and other languages fall back to English key by key.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'shared', 'i18n', 'locales');

function load(lang) {
  const dir = path.join(root, lang);
  const out = {};
  if (!fs.existsSync(dir)) return out;
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
    out[file.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  }
  return out;
}

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

const placeholders = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');
const en = flatten(load('en'));
const problems = [];
for (const [key, value] of Object.entries(en)) if (typeof value !== 'string' || !value.trim()) problems.push(`en: empty or not text: ${key}`);

for (const lang of ['rw']) {
  const tr = flatten(load(lang));
  for (const [key, value] of Object.entries(tr)) {
    if (!(key in en)) { problems.push(`${lang}: extra key not in en: ${key}`); continue; }
    if (typeof value !== 'string' || !value.trim()) problems.push(`${lang}: empty ${key}`);
    else if (placeholders(en[key]) !== placeholders(value)) problems.push(`${lang}: placeholders differ in ${key}`);
  }
  const done = Object.keys(tr).filter(k => k in en).length;
  console.log(`i18n ${lang}: ${done}/${Object.keys(en).length} keys translated (${Math.round(done / Math.max(1, Object.keys(en).length) * 100)}%)`);
}

if (problems.length) {
  console.error(`i18n check failed (${problems.length}):\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`i18n OK: ${Object.keys(en).length} English keys`);
