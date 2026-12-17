// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import manifest from '../../data/snapshot/manifest.json';
// @ts-expect-error a plain script module, without types
import * as writer from '../../scripts/lib/snapshot-manifest.mjs';

const net = vi.hoisted(() => ({ fetch: vi.fn<(url: string) => Promise<unknown>>() }));
vi.mock('./http', () => ({ appFetch: (url: string) => net.fetch(url) }));

type Files = typeof import('./snapshotFiles');
const DIR = resolve(process.cwd(), 'data/snapshot');
const REPO = 'https://raw.githubusercontent.com/3nzog/MOA-TARKOV/main/data/snapshot';
const later = (h: number) => new Date(Date.parse(manifest.generatedAt) + h * 3_600_000).toISOString();

/** The webview's cache storage, as far as it is used. */
function fakeStore() {
  const kept = new Map<string, string>();
  const cache = {
    match: async (url: string) => (kept.has(url) ? new Response(kept.get(url)) : undefined),
    put: async (url: string, res: Response) => void kept.set(url, await res.text()),
    keys: async () => [...kept.keys()].map((url) => ({ url })),
    delete: async (req: { url: string }) => kept.delete(req.url),
  };
  return { kept, caches: { open: async () => cache } };
}

describe('the list of files', () => {
  it('is up to date (else: node scripts/snapshot-manifest.mjs)', () => {
    expect(writer.hashFiles(DIR)).toEqual(manifest.files);
    expect(writer.FORMAT).toBe(manifest.format);
  });

  it('hashes the same in the script and in the app, whatever the line endings or the date written', async () => {
    const { contentHash } = await import('./snapshotFiles');
    const text = readFileSync(resolve(DIR, 'ammo.json'), 'utf8').replace(/\r\n/g, '\n');
    expect(contentHash(text)).toBe(manifest.files.ammo);
    expect(contentHash(text.replace(/\n/g, '\r\n'))).toBe(manifest.files.ammo);
    expect(contentHash(text.replace(/"generatedAt":\s*"[^"]*"/, '"generatedAt":"2030-01-01T00:00:00.000Z"'))).toBe(manifest.files.ammo);
    expect(contentHash(`${text} `)).not.toBe(manifest.files.ammo);
  });
});

describe("the day's copy", () => {
  let files: Files;
  let store: ReturnType<typeof fakeStore>;
  let repo: Record<string, string>;
  const asked = () => net.fetch.mock.calls.map((c) => String(c[0]).replace(`${REPO}/`, ''));
  const start = async () => {
    vi.resetModules();
    files = await import('./snapshotFiles');
  };
  /** What GitHub has: today's files, and the manifest that names them. */
  const publish = (docs: Record<string, unknown>, generatedAt = later(24), over: Record<string, unknown> = {}) => {
    repo = Object.fromEntries(Object.entries(docs).map(([name, d]) => [`${name}.json`, JSON.stringify(d)]));
    const hashes = Object.fromEntries(Object.entries(docs).map(([name, d]) => [name, files.contentHash(JSON.stringify(d))]));
    repo['manifest.json'] = JSON.stringify({ format: manifest.format, generatedAt, files: { ...manifest.files, ...hashes }, ...over });
  };

  beforeEach(async () => {
    localStorage.clear();
    store = fakeStore();
    vi.stubGlobal('caches', store.caches);
    repo = {};
    net.fetch.mockReset();
    net.fetch.mockImplementation(async (url) => {
      const body = repo[String(url).replace(`${REPO}/`, '')];
      return body === undefined ? { ok: false } : { ok: true, text: async () => body };
    });
    await start();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is the app's own until something newer came in", async () => {
    const labels = await files.snapshotFile<Record<string, unknown>>('map-labels');
    expect(Object.keys(labels).length).toBeGreaterThan(5);
    expect(files.isDownloaded('map-labels')).toBe(false);
    expect(net.fetch).not.toHaveBeenCalled();
    await expect(files.snapshotFile('nothing')).rejects.toThrow();
  });

  it('downloads only what changed, uses it, and still has it after a restart', async () => {
    publish({ prices: { items: { today: { a: 1 } } } });
    const told = vi.fn();
    files.onSnapshotChange(told);
    const loadPrices = files.snapshotLoader(() => files.snapshotFile<{ items: object }>('prices'));
    const before = await loadPrices();

    expect(await files.refreshSnapshot(['prices', 'ammo', 'prices'])).toBe(true);
    expect(asked()).toEqual(['manifest.json', 'prices.json']);
    expect(told).toHaveBeenCalledTimes(1);
    expect(files.isDownloaded('prices')).toBe(true);
    const after = await loadPrices();
    expect(after).not.toBe(before);
    expect(after.items).toEqual({ today: { a: 1 } });
    // Asked again: the same object, nothing parsed twice.
    expect(await files.snapshotFile('prices')).toBe(after);

    // Nothing new: one small question, no news.
    expect(await files.refreshSnapshot(['prices', 'ammo'])).toBe(false);
    expect(asked().filter((f) => f === 'prices.json')).toHaveLength(1);
    expect(told).toHaveBeenCalledTimes(1);

    await start();
    expect((await files.snapshotFile<{ items: object }>('prices')).items).toEqual({ today: { a: 1 } });
  });

  it('all the files of a day or none: one that is still the old one waits for the next try', async () => {
    publish({ prices: { items: { today: {} } }, 'map-labels': { m: [] } });
    const good = repo['map-labels.json'];
    repo['map-labels.json'] = '{"m":[{"t":"yesterday"}]}';
    expect(await files.refreshSnapshot(['prices', 'map-labels'])).toBe(false);
    expect(files.isDownloaded('prices')).toBe(false);
    repo['map-labels.json'] = good;
    expect(await files.refreshSnapshot(['prices', 'map-labels'])).toBe(true);
    expect(await files.snapshotFile('map-labels')).toEqual({ m: [] });
    // The prices of the first try were kept, not downloaded again.
    expect(asked().filter((f) => f === 'prices.json')).toHaveLength(1);
  });

  it('a language chosen later gets its names for the day already in use', async () => {
    publish({ 'progression-pt': { items: {} }, 'progression-ru': { items: { x: ['икс'] } } });
    await files.refreshSnapshot(['progression-pt']);
    expect((await files.snapshotFile<{ items: object }>('progression-ru')).items).not.toEqual({ x: ['икс'] });
    expect(await files.refreshSnapshot(['progression-ru'])).toBe(true);
    expect((await files.snapshotFile<{ items: object }>('progression-ru')).items).toEqual({ x: ['икс'] });
  });

  it('throws away the copies of other days', async () => {
    publish({ prices: { items: { one: {} } } });
    await files.refreshSnapshot(['prices']);
    publish({ prices: { items: { two: {} } } }, later(48));
    await files.refreshSnapshot(['prices']);
    expect([...store.kept.values()]).toEqual([JSON.stringify({ items: { two: {} } })]);
  });

  it('keeps its own data: offline, an older day, a format it does not know, no cache storage', async () => {
    expect(await files.refreshSnapshot(['prices'])).toBe(false);
    publish({ prices: { items: {} } }, later(-24));
    expect(await files.refreshSnapshot(['prices'])).toBe(false);
    publish({ prices: { items: {} } }, later(24), { format: manifest.format + 1 });
    expect(await files.refreshSnapshot(['prices'])).toBe(false);
    vi.stubGlobal('caches', undefined);
    publish({ prices: { items: {} } });
    expect(await files.refreshSnapshot(['prices'])).toBe(false);
    expect(files.isDownloaded('prices')).toBe(false);
    expect(asked()).not.toContain('prices.json');
  });

  it("a download the webview threw away: the app's own copy, then downloaded again", async () => {
    publish({ 'map-labels': { m: [] } });
    await files.refreshSnapshot(['map-labels']);
    store.kept.clear();
    await start();
    expect(Object.keys(await files.snapshotFile<object>('map-labels')).length).toBeGreaterThan(5);
    expect(await files.refreshSnapshot(['map-labels'])).toBe(true);
    expect(await files.snapshotFile('map-labels')).toEqual({ m: [] });
  });

  it('a loader that failed tries again', async () => {
    const work = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error('x')).mockResolvedValue(7);
    const load = files.snapshotLoader(work);
    await expect(load()).rejects.toThrow('x');
    expect(await load()).toBe(7);
    expect(await load()).toBe(7);
    expect(work).toHaveBeenCalledTimes(2);
  });
});
