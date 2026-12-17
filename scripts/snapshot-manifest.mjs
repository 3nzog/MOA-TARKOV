// Writes data/snapshot/manifest.json: run it after anything in data/snapshot
// changed (the daily job does). Touches the file only when a hash changed.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMAT, hashFiles } from './lib/snapshot-manifest.mjs';

const DIR = resolve(fileURLToPath(import.meta.url), '..', '..', 'data', 'snapshot');
const OUT = resolve(DIR, 'manifest.json');

const files = hashFiles(DIR);
const before = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const changed = [...new Set([...Object.keys(files), ...Object.keys(before.files ?? {})])].filter((n) => files[n] !== before.files?.[n]);
if (changed.length === 0 && before.format === FORMAT) {
  console.log('manifest.json: nothing new');
} else {
  writeFileSync(OUT, `${JSON.stringify({ format: FORMAT, generatedAt: new Date().toISOString(), files }, null, 2)}\n`);
  console.log(`manifest.json: ${changed.length} of ${Object.keys(files).length} files changed (${changed.join(', ')})`);
}
