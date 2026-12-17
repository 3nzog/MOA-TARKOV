// The day's data, without rebuilding the app.
//
// CI rebuilds data/snapshot every day (prices, quests, hideout, ammo, weapons,
// loot, names in six languages) and the app is built with a copy of it. That
// copy is as old as the build, so the files that changed since are downloaded
// in the background into the webview's cache storage:
//
//   manifest.json     says the hash of every file (2 KB)
//   refreshSnapshot   asks GitHub for it, downloads only the files whose hash is
//                     new and starts using them once they are all here: the files
//                     of one day belong together
//   snapshotFile      hands out the newest copy on this PC; never waits for the
//                     network
//
// No network, no cache storage, a download cut short: the copy inside the app
// is always there.
import bundledManifest from '../../data/snapshot/manifest.json';
import { safeGet, safeSet } from '../util/safeStorage';
import { appFetch } from './http';
import { SNAPSHOT_URL } from './snapshot';

export interface Manifest {
  /** Raised when older code can no longer read the files (scripts/lib/snapshot-manifest.mjs). */
  format: number;
  generatedAt: string;
  /** File name without ".json" → hash of its content. */
  files: Record<string, string>;
}

const BUILT_IN: Manifest = bundledManifest;
const KEY = 'tc_snapshot_v1';
const STORE = 'moa-snapshot';
const MANIFEST_TIMEOUT_MS = 8_000;
const FILE_TIMEOUT_MS = 60_000;

const builtInFiles = import.meta.glob<{ default: unknown }>([
  '../../data/snapshot/*.json',
  '!../../data/snapshot/manifest.json',
  '!../../data/snapshot/wipe.json',
]);

/** The same hash as scripts/lib/snapshot-manifest.mjs writes (cyrb53). */
export function contentHash(text: string): string {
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

/** A manifest this code can use, or null. */
export function parseManifest(raw: unknown): Manifest | null {
  const o = raw as Partial<Manifest> | null;
  if (!o || typeof o !== 'object' || o.format !== BUILT_IN.format) return null;
  if (typeof o.generatedAt !== 'string' || Number.isNaN(Date.parse(o.generatedAt))) return null;
  if (!o.files || typeof o.files !== 'object') return null;
  const files = Object.fromEntries(Object.entries(o.files).filter(([name, hash]) => /^[a-z-]+$/.test(name) && typeof hash === 'string'));
  return { format: o.format, generatedAt: o.generatedAt, files };
}

const newer = (a: Manifest, b: Manifest): boolean => Date.parse(a.generatedAt) > Date.parse(b.generatedAt);

/** The last version downloaded whole; undefined = not read from this PC yet. */
let downloaded: Manifest | null | undefined;

/** The version in use: the downloaded one, unless the app was built with a newer one. */
function current(): Manifest {
  if (downloaded === undefined) {
    try {
      downloaded = parseManifest(JSON.parse(safeGet(KEY) ?? 'null'));
    } catch {
      downloaded = null;
    }
  }
  return downloaded && newer(downloaded, BUILT_IN) ? downloaded : BUILT_IN;
}

async function openStore(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(STORE);
  } catch {
    return null;
  }
}

/** The key carries the hash: a copy is never mistaken for another day's. */
const storeKey = (name: string, hash: string): string => `${SNAPSHOT_URL}/${name}.json?v=${hash}`;

// What is loaded and still used somewhere is handed out again, not parsed
// twice (prices are read by the planner, the route and the price check). Weak:
// nothing stays in memory because of this list.
const alive = new Map<string, { hash: string; ref: WeakRef<object> }>();

async function fromStore(name: string, hash: string): Promise<unknown> {
  const had = alive.get(name);
  const same = had?.hash === hash ? had.ref.deref() : undefined;
  if (same) return same;
  try {
    const kept = await (await openStore())?.match(storeKey(name, hash));
    const value: unknown = kept ? await kept.json() : null;
    if (value && typeof value === 'object') alive.set(name, { hash, ref: new WeakRef(value) });
    return value;
  } catch {
    return null;
  }
}

/** True when `name` comes from a download newer than the app. */
export const isDownloaded = (name: string): boolean => current().files[name] !== BUILT_IN.files[name];

/**
 * data/snapshot/<name>.json, the newest copy on this PC: the downloaded one
 * when it is newer than the app, else the app's own. Rejects only for a file
 * that does not exist.
 */
export async function snapshotFile<T>(name: string): Promise<T> {
  const hash = current().files[name];
  if (hash && hash !== BUILT_IN.files[name]) {
    const kept = await fromStore(name, hash);
    if (kept) return kept as T;
  }
  const load = builtInFiles[`../../data/snapshot/${name}.json`];
  if (!load) throw new Error(`data/snapshot/${name}.json is not in the app`);
  return (await load()).default as T;
}

// ---- new data while the app is open -------------------------------------------

let version = 0;
const listeners = new Set<() => void>();

/** Goes up by one each time newer data came in. */
export const snapshotVersion = (): number => version;

export function onSnapshotChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/**
 * A loader that does its work once, however many ask, and once more after newer
 * data came in (or after a failure).
 */
export function snapshotLoader<T>(load: () => Promise<T>): () => Promise<T> {
  let memo: { version: number; value: Promise<T> } | null = null;
  return () => {
    if (!memo || memo.version !== version) {
      const mine = { version, value: load() };
      mine.value.catch(() => {
        if (memo === mine) memo = null;
      });
      memo = mine;
    }
    return memo.value;
  };
}

async function getText(file: string, timeout: number): Promise<string | null> {
  try {
    const res = await appFetch(`${SNAPSHOT_URL}/${file}`, { signal: AbortSignal.timeout(timeout) });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

async function refresh(names: readonly string[]): Promise<boolean> {
  const store = await openStore();
  if (!store) return false;
  const text = await getText('manifest.json', MANIFEST_TIMEOUT_MS);
  if (text === null) return false;
  let remote: Manifest | null;
  try {
    remote = parseManifest(JSON.parse(text));
  } catch {
    remote = null;
  }
  const now = current();
  const next = remote && newer(remote, now) ? remote : now;

  let got = 0;
  for (const name of new Set(names)) {
    const hash = next.files[name];
    if (!hash || hash === BUILT_IN.files[name] || (await store.match(storeKey(name, hash)))) continue;
    const body = await getText(`${name}.json`, FILE_TIMEOUT_MS);
    // GitHub keeps each file up to five minutes: one still behind the manifest
    // is not this version's. The whole version waits for the next try.
    if (body === null || contentHash(body) !== hash) return false;
    await store.put(storeKey(name, hash), new Response(body, { headers: { 'Content-Type': 'application/json' } }));
    got += 1;
  }
  if (next === now && got === 0) return false;

  if (next !== now) {
    downloaded = next;
    safeSet(KEY, JSON.stringify(next));
  }
  // The copies of other days go.
  const keep = new Set(Object.entries(next.files).map(([name, hash]) => storeKey(name, hash)));
  for (const req of await store.keys()) if (!keep.has(req.url)) await store.delete(req);

  version += 1;
  for (const cb of [...listeners]) cb();
  return true;
}

let running: Promise<boolean> | null = null;

/**
 * Brings the files of `names` up to GitHub's. True when something new came in.
 * Never rejects; one at a time.
 */
export function refreshSnapshot(names: readonly string[]): Promise<boolean> {
  running ??= refresh(names)
    .catch(() => false)
    .finally(() => {
      running = null;
    });
  return running;
}
