import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const srcDir = path.join(root, 'src');
const localesDir = path.join(srcDir, 'i18n', 'locales');
const langs = ['en', 'hi', 'ta', 'te', 'kn', 'ml'];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'locales') continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function getByPath(obj, dotted) {
  return dotted
    .split('.')
    .reduce((cur, part) => (cur && typeof cur === 'object' ? cur[part] : undefined), obj);
}

function flatten(obj, prefix = '', out = new Set()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out.add(key);
  }
  return out;
}

const localeData = Object.fromEntries(
  langs.map((l) => [l, JSON.parse(fs.readFileSync(path.join(localesDir, `${l}.json`), 'utf8'))])
);

const enKeys = flatten(localeData.en);
const errors = [];

// 1. Cross-locale parity check
for (const lang of langs.slice(1)) {
  const keys = flatten(localeData[lang]);
  const missing = [...enKeys].filter((k) => !keys.has(k));
  const extra = [...keys].filter((k) => !enKeys.has(k));
  if (missing.length) errors.push(`${lang}.json missing ${missing.length} keys: ${missing.slice(0, 15).join(', ')}`);
  if (extra.length) errors.push(`${lang}.json extra ${extra.length} keys: ${extra.slice(0, 15).join(', ')}`);
}

// 2. Scan EquipmentRental (and report full-app static t() coverage)
const eqFile = path.join(srcDir, 'pages', 'EquipmentRental.tsx');
const eqText = fs.readFileSync(eqFile, 'utf8');
const eqKeys = new Set([...eqText.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_.-]+)['"]/g)].map((m) => m[1]));
if (eqKeys.size === 0) {
  errors.push('EquipmentRental.tsx has 0 t() translation calls');
}
for (const key of eqKeys) {
  for (const lang of langs) {
    if (getByPath(localeData[lang], key) === undefined) {
      errors.push(`EquipmentRental.tsx key "${key}" missing in ${lang}.json`);
    }
  }
}

// 3. Check ALL static t('namespace.key') calls across src/ (skip dynamic prefixes ending with '.')
const allMissing = new Map();
for (const file of walk(srcDir)) {
  const txt = fs.readFileSync(file, 'utf8');
  for (const m of txt.matchAll(/\bt\(\s*['"]([a-zA-Z0-9_]+\.[a-zA-Z0-9_.-]+)['"]/g)) {
    const key = m[1];
    if (key.endsWith('.') || key.includes('..')) continue;
    for (const lang of langs) {
      if (getByPath(localeData[lang], key) === undefined) {
        const arr = allMissing.get(key) || [];
        const tag = `${path.relative(srcDir, file)}:${lang}`;
        if (!arr.includes(tag)) arr.push(tag);
        allMissing.set(key, arr);
      }
    }
  }
}

if (allMissing.size > 0) {
  for (const [key, where] of allMissing.entries()) {
    errors.push(`Missing key "${key}" (${where.slice(0, 6).join(', ')})`);
  }
}

if (errors.length > 0) {
  console.error(`i18n check FAILED (${errors.length} issue(s)):`);
  for (const e of errors.slice(0, 80)) console.error(`  - ${e}`);
  if (errors.length > 80) console.error(`  ... and ${errors.length - 80} more`);
  process.exit(1);
}

console.log(`i18n check PASSED: ${enKeys.size} keys synced across 6 locales, EquipmentRental has ${eqKeys.size} translated keys, 0 missing static t() keys.`);
