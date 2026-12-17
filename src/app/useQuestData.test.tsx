import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { TarkovTask } from '../api/types';
import type { DerivedQuestState } from '../quests/derive';
import { markQuestAccepted } from '../state/localProgress';

const api = vi.hoisted(() => ({
  getTasks: vi.fn<(lang: string) => Promise<TarkovTask[]>>(),
  stale: { stale: false, servedAt: null } as { stale: boolean; servedAt: number | null },
}));
vi.mock('../api/tarkov-dev', () => ({
  TarkovDevClient: class {
    private lang: string;
    constructor(lang: string) {
      this.lang = lang;
    }
    getTasks() {
      return api.getTasks(this.lang);
    }
    get staleInfo() {
      return api.stale;
    }
  },
}));

const lang = vi.hoisted(() => ({ language: 'en', listeners: new Set<() => void>() }));
vi.mock('../i18n', () => ({
  i18n: {
    get language() {
      return lang.language;
    },
    on: (_event: string, cb: () => void) => lang.listeners.add(cb),
    off: (_event: string, cb: () => void) => lang.listeners.delete(cb),
  },
}));
const t = vi.hoisted(() => (key: string) => key);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));

import { TASKS_RECHECK_MS, TASKS_RETRY_MS, useQuestData } from './useQuestData';

const T0 = Date.parse('2026-12-04T12:00:00Z');
const task = (id: string): TarkovTask => ({ id, name: id, objectives: [] }) as unknown as TarkovTask;

describe('useQuestData', () => {
  let root: Root;
  let out: ReturnType<typeof useQuestData>;
  let loadingSeen: boolean[];
  const onDerived = vi.fn<(s: DerivedQuestState) => void>();
  const onRefreshError = vi.fn<(m: string) => void>();

  function Probe() {
    out = useQuestData({ onDerived, onRefreshError });
    loadingSeen.push(out.loading);
    return null;
  }
  const flush = () =>
    act(async () => {
      for (let i = 0; i < 5; i++) await Promise.resolve();
    });
  async function mount(): Promise<void> {
    await act(async () => root.render(<Probe />));
    await flush();
  }
  const accept = (id: string) => act(() => out.setProgress((p) => markQuestAccepted(p, id)));
  const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers({ now: T0, toFake: ['Date'] });
    localStorage.clear();
    api.getTasks.mockReset();
    api.getTasks.mockResolvedValue([task('a'), task('b')]);
    api.stale = { stale: false, servedAt: null };
    lang.language = 'en';
    lang.listeners.clear();
    onDerived.mockClear();
    onRefreshError.mockClear();
    loadingSeen = [];
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it('derives a quest event from the list in memory: no fetch, no loading flag', async () => {
    await mount();
    expect(api.getTasks).toHaveBeenCalledTimes(1);
    expect(out.questState?.available).toEqual([]);
    const tasks = out.tasks;
    loadingSeen = [];

    await accept('a');

    expect(api.getTasks).toHaveBeenCalledTimes(1);
    expect(out.questState?.available.map((x) => x.id)).toEqual(['a']);
    expect(out.tasks).toBe(tasks);
    expect(loadingSeen).not.toContain(true);
    // The event persisted, as before.
    expect(JSON.parse(localStorage.getItem('tc_local_progress_v1')!).acceptedQuestIds).toEqual(['a']);
  });

  it('hands every new state to onDerived', async () => {
    await mount();
    await accept('b');
    expect(onDerived).toHaveBeenCalledTimes(2);
    expect(onDerived.mock.calls[1][0].available.map((x) => x.id)).toEqual(['b']);
  });

  it('fetches the list again on a language switch', async () => {
    await mount();
    lang.language = 'pt';
    api.getTasks.mockResolvedValue([task('pt-a')]);
    await act(async () => lang.listeners.forEach((cb) => cb()));
    await flush();

    expect(api.getTasks).toHaveBeenLastCalledWith('pt');
    expect(out.tasks.map((x) => x.id)).toEqual(['pt-a']);
  });

  it('a slow load for the previous language never lands after the new one', async () => {
    let finishOld: (tasks: TarkovTask[]) => void = () => undefined;
    api.getTasks.mockImplementationOnce(() => new Promise((resolve) => (finishOld = resolve)));
    await mount();
    lang.language = 'pt';
    api.getTasks.mockResolvedValue([task('pt-a')]);
    await act(async () => lang.listeners.forEach((cb) => cb()));
    await flush();

    finishOld([task('en-a')]);
    await flush();

    expect(out.tasks.map((x) => x.id)).toEqual(['pt-a']);
    expect(out.loading).toBe(false);
  });

  it('a manual refresh fetches again, and clears the old-data notice once current', async () => {
    api.stale = { stale: true, servedAt: T0 - 3 * 24 * 3600_000 };
    await mount();
    expect(out.staleSince).toBe(T0 - 3 * 24 * 3600_000);

    api.stale = { stale: false, servedAt: null };
    await act(() => out.refresh());

    expect(api.getTasks).toHaveBeenCalledTimes(2);
    expect(out.staleSince).toBeNull();
    expect(out.lastSynced).toBe(Date.now());
  });

  it('a failed manual refresh is a toast, and the list on screen stays', async () => {
    await mount();
    api.getTasks.mockRejectedValueOnce(new Error('offline'));
    await act(() => out.refresh());

    expect(onRefreshError).toHaveBeenCalledWith('errors.refreshFailed');
    expect(out.error).toBeNull();
    expect(out.tasks.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('re-reads the list on a quest event an hour later, quietly', async () => {
    await mount();
    later(TASKS_RECHECK_MS - 1000);
    await accept('a');
    expect(api.getTasks).toHaveBeenCalledTimes(1);

    later(2000);
    loadingSeen = [];
    api.getTasks.mockResolvedValue([task('a'), task('b'), task('c')]);
    await accept('b');
    await flush();

    expect(api.getTasks).toHaveBeenCalledTimes(2);
    expect(out.tasks.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(loadingSeen).not.toContain(true);
  });

  it('an old copy served offline is retried on the next quest event after a minute', async () => {
    api.stale = { stale: true, servedAt: T0 - 3 * 24 * 3600_000 };
    await mount();
    const tasks = out.tasks;

    later(TASKS_RETRY_MS / 2);
    await accept('a');
    expect(api.getTasks).toHaveBeenCalledTimes(1);

    later(TASKS_RETRY_MS);
    await accept('b');
    await flush();
    expect(api.getTasks).toHaveBeenCalledTimes(2);
    // Still offline: the same old copy came back, and the list in memory stays.
    expect(out.tasks).toBe(tasks);

    // Back online: the next due event brings the current list and drops the notice.
    later(TASKS_RETRY_MS);
    api.stale = { stale: false, servedAt: null };
    api.getTasks.mockResolvedValue([task('a'), task('b'), task('new')]);
    await accept('new');
    await flush();
    expect(out.tasks.map((x) => x.id)).toEqual(['a', 'b', 'new']);
    expect(out.staleSince).toBeNull();
  });

  it('with no list at all, the error stays until a later load brings one', async () => {
    api.getTasks.mockRejectedValueOnce(new Error('every tier is empty'));
    await mount();
    expect(out.error).toBe('errors.failedToLoadQuestData');
    expect(out.questState).toBeNull();

    later(TASKS_RETRY_MS);
    await accept('a');
    await flush();

    expect(out.error).toBeNull();
    expect(out.questState?.available.map((x) => x.id)).toEqual(['a']);
  });
});
