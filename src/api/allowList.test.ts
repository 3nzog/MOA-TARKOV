// The installed app can only download from the addresses listed in
// src-tauri/capabilities/default.json. One that is in the code and not in the
// list is refused, and nobody notices: the app goes on with its built-in data.
// That is how the daily quests, prices and progression stopped arriving once
// the snapshot moved to this repository.
import { describe, expect, it } from 'vitest';
import capabilities from '../../src-tauri/capabilities/default.json';

const sources = import.meta.glob<string>('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

// Addresses in a downloader's file that are only links, for the browser to open.
const LINKS = new Set(['https://escapefromtarkov.fandom.com/wiki/']);

const allowed: RegExp[] = capabilities.permissions.flatMap((p) =>
  typeof p === 'object' && p.identifier === 'http:default'
    ? p.allow.map((a) => new RegExp(`^${a.url.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`))
    : [],
);

/** Every address a file that downloads keeps in a constant. */
function addresses(): { file: string; url: string }[] {
  return Object.entries(sources)
    .filter(([file, code]) => !/\.test\.tsx?$/.test(file) && !file.endsWith('/http.ts') && /\bappFetch\(/.test(code))
    .flatMap(([file, code]) => [...code.matchAll(/const \w+ = '(https?:\/\/[^']+)'/g)].map((m) => ({ file, url: m[1] })))
    .filter((a) => !LINKS.has(a.url));
}

describe('what the installed app may download', () => {
  it('finds the downloaders', () => {
    const files = addresses().map((a) => a.file);
    for (const name of ['snapshot.ts', 'tarkov-dev.ts', 'cloud.ts', 'priceLog.ts', 'wikiGuide.ts', 'wikiExtracts.ts']) {
      expect(files.some((f) => f.endsWith(`/${name}`)), name).toBe(true);
    }
  });

  it.each(addresses())('$url ($file)', ({ url }) => {
    // The constants are bases ("…/data/snapshot"): what is fetched goes on from there.
    const asked = [url, `${url}/x/y.json`, `${url}?a=1`];
    expect(asked.some((u) => allowed.some((re) => re.test(u))), `${url} is not in src-tauri/capabilities/default.json`).toBe(true);
  });
});
