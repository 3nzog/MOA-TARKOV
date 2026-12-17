import { beforeEach, describe, expect, it, vi } from 'vitest';

// The files as snapshotFiles.ts hands them out (downloaded or the app's own).
const files = vi.hoisted(() => ({ docs: {} as Record<string, unknown>, downloaded: false }));
vi.mock('./snapshotFiles', () => ({
  snapshotFile: async (name: string) => {
    if (!(name in files.docs)) throw new Error(`no ${name}`);
    return files.docs[name];
  },
  isDownloaded: () => files.downloaded,
}));

import { loadProgression } from './progression';

describe('loadProgression', () => {
  beforeEach(() => {
    files.downloaded = false;
    files.docs = {
      progression: { generatedAt: '2026-12-04T00:00:00.000Z', tasks: { someTask: { lvl: 5 } } },
      prices: { generatedAt: '2026-12-04T10:00:00.000Z', items: { a: { b: 100, a: 250 } } },
      'progression-en': { items: { a: ['Item A', 'A'] } },
      'progression-pt': { items: { a: ['Item A em português', 'A'] } },
    };
  });

  it('joins the tasks, the prices and the names of the language', async () => {
    const data = await loadProgression('pt');
    expect(data?.source).toBe('bundled');
    expect(Object.keys(data?.tasks ?? {})).toEqual(['someTask']);
    expect(data?.prices.a.avg24h).toBe(250);
    expect(data?.pricesAt).toBe(Date.parse('2026-12-04T10:00:00.000Z'));
    expect(data?.names.items.a).toEqual({ name: 'Item A em português', short: 'A' });
  });

  it('says when the prices are the downloaded ones', async () => {
    files.downloaded = true;
    expect((await loadProgression('pt'))?.source).toBe('remote');
  });

  it('works without prices, and in English without the names of the language', async () => {
    delete files.docs.prices;
    delete files.docs['progression-pt'];
    const data = await loadProgression('pt');
    expect(data?.pricesAt).toBeNull();
    expect(data?.names.items.a.name).toBe('Item A');
  });

  it('is null without the tasks', async () => {
    delete files.docs.progression;
    expect(await loadProgression('pt')).toBeNull();
    files.docs.progression = { tasks: {} };
    expect(await loadProgression('pt')).toBeNull();
  });
});
