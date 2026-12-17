// @vitest-environment jsdom
// Starting from zero (a wipe) with TarkovTracker connected: what it has of the
// character before must not come back, and emptying the lists is not sent there.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const site = vi.hoisted(() => ({
  data: {} as Record<string, unknown>,
  etag: 0,
  objective: vi.fn<(id: string, state: string) => Promise<void>>(async () => undefined),
  tasks: vi.fn<(updates: unknown) => Promise<void>>(async () => undefined),
  level: vi.fn<(level: number) => Promise<void>>(async () => undefined),
}));
vi.mock('../services/tracker', () => ({
  inTauri: () => true,
  asTrackerError: (e: unknown) => ({ code: 'unexpected', message: String(e), retryAfter: null }),
  trackerHasKey: async () => true,
  trackerTokenInfo: async () => ({ permissions: ['GP', 'WP'], gameMode: 'seasonal', note: '' }),
  trackerGetProgress: async (etag: string | null) =>
    etag === String(site.etag)
      ? { notModified: true, etag, data: null, gameMode: null }
      : { notModified: false, etag: String(site.etag), data: site.data, gameMode: 'seasonal' },
  trackerUpdateObjective: site.objective,
  trackerUpdateTasks: site.tasks,
  trackerSetLevel: site.level,
  trackerOpenKeyWindow: async () => undefined,
  trackerSetKey: async () => undefined,
  trackerRemoveKey: async () => undefined,
}));

import { normalizeProgress, setQuestOverride, startOver, type LocalProgress } from '../state/localProgress';
import { EMPTY_PLANNER, startOverPlanner, toggleIn, type PlannerState } from '../state/planner';
import { useTracker, type TrackerApi } from './useTracker';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MIN = 60_000;
const payload = (completed: string[], objectives: string[], playerLevel: number) => ({
  tasksProgress: completed.map((id) => ({ id, complete: true })),
  taskObjectivesProgress: objectives.map((id) => ({ id, complete: true })),
  hideoutModulesProgress: [],
  playerLevel,
  pmcFaction: 'USEC',
  displayName: 'P',
});
const publish = (completed: string[], objectives: string[], level: number) => {
  site.data = payload(completed, objectives, level);
  site.etag += 1;
};

describe('TarkovTracker and a new character', () => {
  let root: Root;
  let tracker: TrackerApi;
  let progress: LocalProgress;
  let planner: PlannerState;
  let reset: () => void;
  let tick: (id: string) => void;
  let mark: (id: string) => void;

  function App() {
    const [p, setP] = useState<LocalProgress>(() => normalizeProgress(null));
    const [pl, setPl] = useState<PlannerState>(EMPTY_PLANNER);
    const api = useTracker({ progress: p, setProgress: setP, checkedObjectives: pl.checkedObjectives, updatePlanner: setPl, stations: [] });
    // Handed to the test after every render.
    tracker = api;
    progress = p;
    planner = pl;
    reset = () => {
      api.holdOld();
      setP((cur) => startOver(cur, 5000, 'USEC', []));
      setPl((cur) => startOverPlanner(cur, 5000));
    };
    tick = (id) => setPl((cur) => ({ ...cur, checkedObjectives: toggleIn(cur.checkedObjectives, id) }));
    mark = (id) => setP((cur) => setQuestOverride(cur, id, 'complete'));
    return null;
  }
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const sent = () => site.objective.mock.calls.length + site.tasks.mock.calls.length + site.level.mock.calls.length;

  beforeEach(async () => {
    vi.useFakeTimers();
    localStorage.clear();
    for (const f of [site.objective, site.tasks, site.level]) f.mockClear();
    publish(['a', 'b', 'c', 'd'], ['o1', 'o2'], 40);
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<App />));
    await wait(1000);
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
  });

  it('takes nothing of the old one until it is reset there, and sends none of the emptying', async () => {
    expect(progress.remoteCompletedIds).toEqual(['a', 'b', 'c', 'd']);
    expect(planner.checkedObjectives).toEqual(['o1', 'o2']);
    expect(progress.playerLevel).toBe(40);

    await act(async () => reset());
    await wait(10_000);
    expect(sent()).toBe(0);
    expect(tracker.holdsOld).toBe(true);

    // It changes over there, but it is still the old character.
    publish(['a', 'b', 'c', 'd', 'e'], ['o1', 'o2', 'o3'], 41);
    await wait(6 * MIN);
    expect(progress).toMatchObject({ remoteCompletedIds: [], playerLevel: 1 });
    expect(planner.checkedObjectives).toEqual([]);
    expect(tracker.holdsOld).toBe(true);

    // What the new character does is sent as always.
    await act(async () => tick('o9'));
    await act(async () => mark('q9'));
    await wait(10_000);
    expect(site.objective).toHaveBeenCalledWith('o9', 'completed');
    expect(site.tasks).toHaveBeenCalledTimes(1);

    // Reset there: from now on it counts, and what is ticked here stays.
    publish(['n'], [], 3);
    await wait(6 * MIN);
    expect(tracker.holdsOld).toBe(false);
    expect(progress.remoteCompletedIds).toEqual(['n']);
    expect(planner.checkedObjectives).toEqual(['o9']);
  });

  it('can be told that it is this character after all', async () => {
    await act(async () => reset());
    expect(tracker.holdsOld).toBe(true);
    await act(async () => tracker.releaseOld());
    await wait(1000);
    expect(tracker.holdsOld).toBe(false);
    expect(progress.remoteCompletedIds).toEqual(['a', 'b', 'c', 'd']);
    expect(planner.checkedObjectives).toEqual(['o1', 'o2']);
  });

  it('holds nothing when it had nothing', async () => {
    publish([], [], 1);
    await wait(6 * MIN);
    await act(async () => reset());
    expect(tracker.holdsOld).toBe(false);
  });
});
