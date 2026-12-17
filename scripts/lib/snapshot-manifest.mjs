// The list of what is in data/snapshot: the hash of every file. The installed
// app reads it (2 KB) to know which files changed since it was built, and
// downloads only those (src/api/snapshotFiles.ts).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Which formats the files are in. An installed app keeps its built-in data when
 * this number is not the one it knows: raise it when a file changes in a way
 * older code cannot read (new optional fields are fine).
 */
export const FORMAT = 1;

// wipe.json is asked for on its own, every hour (src/wipe/wipe.ts).
const LEFT_OUT = new Set(['manifest.json', 'wipe.json']);

/**
 * A short hash of what a file says (cyrb53). The line endings of a Windows
 * checkout and the time it was written do not count. The same function as
 * contentHash in src/api/snapshotFiles.ts; a test holds them together.
 */
export function contentHash(text) {
  const s = text.replace(/\r\n/g, '\n').replace(/"generatedAt":\s*"[^"]*"/, '"generatedAt":""');
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** name (without ".json") → hash, for every file of the folder. */
export function hashFiles(dir) {
  const files = {};
  for (const file of readdirSync(dir).sort()) {
    if (!file.endsWith('.json') || LEFT_OUT.has(file)) continue;
    files[file.slice(0, -5)] = contentHash(readFileSync(join(dir, file), 'utf8'));
  }
  return files;
}
