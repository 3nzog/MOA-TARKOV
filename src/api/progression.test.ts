import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The bundled copy is a lazily imported module: counting the imports tells
// whether it was parsed at all.
const bundled = vi.hoisted(() => ({ imports: 0 }));
vi.mock('../../data/snapshot/progression.json', () => {
  bundled.imports += 1;
  return { default: { generatedAt: '2026-11-30T00:00:00.000Z', tasks: { bundledTask: { lvl: 2 } } } };
});
vi.mock('../../data/snapshot/prices.json', () => ({ default: { generatedAt: '2026-11-30T00:00:00.000Z', items: {} } }));

const REPO = 'https://raw.githubusercontent.com/3nzog/MOA-TARKOV/main/data/snapshot/';

const remoteDocs: Record<string, unknown> = {
  'progression.json': { generatedAt: '2026-12-04T00:00:00.000Z', tasks: { remoteTask: { lvl: 5 } } },
  'prices.json': { generatedAt: '2026-12-04T00:00:00.000Z', items: {} },
  'progression-en.json': { items: { a: ['Item A', 'A'] } },
};

function serve(docs: Record<string, unknown>) {
  return vi.fn(async (url: string) => {
    const name = String(url).split('/').pop() ?? '';
    const body = docs[name];
    if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  });
}

describe('loadProgression', () => {
  let loadProgression: typeof import('./progression').loadProgression;

  beforeEach(async () => {
    bundled.imports = 0;
    vi.resetModules();
    ({ loadProgression } = await import('./progression'));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reads the app's own repo, and then never parses the bundled copy", async () => {
    const fetchMock = serve(remoteDocs);
    vi.stubGlobal('fetch', fetchMock);

    const data = await loadProgression('en');

    expect(data?.source).toBe('remote');
    expect(Object.keys(data?.tasks ?? {})).toEqual(['remoteTask']);
    expect(data?.names.items.a).toEqual({ name: 'Item A', short: 'A' });
    expect(bundled.imports).toBe(0);
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.sort()).toEqual([`${REPO}prices.json`, `${REPO}progression-en.json`, `${REPO}progression.json`]);
  });

  it('falls back to the bundled copy when the repo cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));

    const data = await loadProgression('en');

    expect(data?.source).toBe('bundled');
    expect(Object.keys(data?.tasks ?? {})).toEqual(['bundledTask']);
    expect(bundled.imports).toBe(1);
  });

  it('a repo copy without the names counts as missing', async () => {
    const { 'progression-en.json': _names, ...withoutNames } = remoteDocs;
    void _names;
    vi.stubGlobal('fetch', serve(withoutNames));

    const data = await loadProgression('en');

    expect(data?.source).toBe('bundled');
  });
});
