// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const bus = vi.hoisted(() => ({ heard: [] as ((e: { payload: { key: string; value: unknown } }) => void)[] }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: async (_: string, cb: (e: { payload: { key: string; value: unknown } }) => void) => {
    bus.heard.push(cb);
    return () => undefined;
  },
}));
vi.mock('./useLink', () => ({ useLink: () => ({ available: true, host: null, client: { state: 'linked' } }) }));

import { setTraderLevels, traderLevels } from '../gunsmith/availability';
import { normalizeProgress, startOver, type LocalProgress } from '../state/localProgress';
import { EMPTY_PLANNER, type PlannerState } from '../state/planner';
import { useMirroredCharacter } from './mirroredCharacter';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('the game PC\'s character on the extra screen', () => {
  let root: Root;
  let progress: LocalProgress;
  let planner: PlannerState;
  let reset: () => void;
  const send = (key: string, value: unknown) => act(async () => bus.heard.forEach((cb) => cb({ payload: { key, value } })));

  function Screen() {
    const [p, setP] = useState<LocalProgress>(() => normalizeProgress(null));
    const [pl, setPl] = useState<PlannerState>(EMPTY_PLANNER);
    useMirroredCharacter(p.epoch, setP, setPl);
    progress = p;
    planner = pl;
    reset = () => setP((cur) => startOver(cur, 5000, 'USEC', [], 9000));
    return null;
  }

  beforeEach(async () => {
    bus.heard.length = 0;
    localStorage.clear();
    setTraderLevels({ levels: {}, flea: null, set: false });
    root = createRoot(document.createElement('div'));
    await act(async () => root.render(<Screen />));
  });
  afterEach(() => act(() => root.unmount()));

  it('replaces this one', async () => {
    await send('progress', { completedQuestIds: ['a'] });
    await send('planner', { stationLevels: { s: 2 } });
    await send('traders', { levels: { prapor: 3 }, set: true });
    expect(progress.completedQuestIds).toEqual(['a']);
    expect(planner.stationLevels).toEqual({ s: 2 });
    expect(traderLevels().levels).toEqual({ prapor: 3 });
  });

  it('not when it is the one from before starting from zero here', async () => {
    await act(async () => reset());
    // It connects again: what it still has, in the order it is sent.
    await send('progress', { completedQuestIds: ['a'] });
    await send('planner', { stationLevels: { s: 2 } });
    await send('traders', { levels: { prapor: 3 }, set: true });
    expect(progress).toMatchObject({ completedQuestIds: [], since: 5000 });
    expect(planner.stationLevels).toEqual({});
    expect(traderLevels().levels).toEqual({});

    // Started from zero there too, later: that one is the character now.
    await send('progress', { completedQuestIds: ['n'], since: 5000, epoch: 12_000 });
    await send('planner', { stationLevels: { s: 1 } });
    expect(progress.completedQuestIds).toEqual(['n']);
    expect(planner.stationLevels).toEqual({ s: 1 });
  });
});
