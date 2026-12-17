// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}(${Object.values(o).join(',')})` : k);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t, i18n: { language: 'en' } }) }));
vi.mock('../sound/sounds', () => ({ playSound: () => undefined }));

import { setTraderLevels, traderLevels } from '../gunsmith/availability';
import { hideoutTimers, replaceTimers } from '../hideout/timers';
import { applyQuestEvent, effectiveStatus, normalizeProgress, type LocalProgress } from '../state/localProgress';
import { EMPTY_PLANNER, type PlannerState } from '../state/planner';
import type { QuestEventRecord } from '../state/raidHistory';
import { readBefore, readSeason, seasonTurn, writeSeason, type TurnFacts } from './newCharacter';
import StartOver from './StartOver';
import { useSeasonTurn, type SeasonTurn } from './useSeasonTurn';
import type { StartedSeason } from './wipe';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
  observe() {}
  disconnect() {}
};
(globalThis as unknown as { CSS: unknown }).CSS ??= { escape: (s: string) => s };

const DAY = 86_400_000;
const START = new Date(2026, 11, 24);
const kord: StartedSeason = { season: 1, name: 'Kord Breach', start: new Date(2026, 7, 3), day: 137, running: false };
const untar: StartedSeason = { season: 2, name: 'UNTAR Control', start: START, day: 2, running: true };
const late = { ...untar, day: 60 };

describe('whether to ask', () => {
  const facts = (o: Partial<TurnFacts>): TurnFacts => ({
    started: untar,
    noted: 1,
    since: null,
    empty: false,
    datedBefore: true,
    ...o,
  });
  it('asks when the season turned, once', () => {
    expect(seasonTurn(facts({}))).toBe('ask');
    // With no dates at all (only the hideout is marked) the season noted is enough.
    expect(seasonTurn(facts({ datedBefore: false }))).toBe('ask');
    expect(seasonTurn(facts({ noted: 2 }))).toBe('offer');
  });
  it('asks nothing between seasons, with nothing saved, or after starting over', () => {
    expect(seasonTurn(facts({ started: kord }))).toBeNull();
    expect(seasonTurn(facts({ started: null }))).toBeNull();
    expect(seasonTurn(facts({ empty: true }))).toBeNull();
    expect(seasonTurn(facts({ since: START.getTime() }))).toBeNull();
    expect(seasonTurn(facts({ since: START.getTime() - 100 * DAY }))).toBe('ask');
  });
  it('the first time this version runs, only dates tell: quests from before, early in the season', () => {
    expect(seasonTurn(facts({ noted: null }))).toBe('ask');
    expect(seasonTurn(facts({ noted: null, datedBefore: false }))).toBeNull();
    expect(seasonTurn(facts({ noted: null, started: late }))).toBeNull();
  });
  it('who plays on since the season began is not offered anything', () => {
    expect(seasonTurn(facts({ noted: 2, datedBefore: false }))).toBeNull();
    expect(seasonTurn(facts({ noted: 2, started: late }))).toBeNull();
  });
});

describe('the turn of a season', () => {
  let host: HTMLDivElement;
  let root: Root;
  let turn: SeasonTurn;
  let progress: LocalProgress;
  let planner: PlannerState;
  let setStarted: (s: StartedSeason | null) => void;
  let setBusy: (b: boolean) => void;
  const said: string[] = [];
  const tracker = { hasKey: true, holdOld: vi.fn(), releaseOld: vi.fn() };
  const events: QuestEventRecord[] = [];

  const oldProgress = () => {
    let p = normalizeProgress({ playerLevel: 30, levelSet: true, faction: 'USEC', factionSet: true });
    p = applyQuestEvent(p, 'old', 'Finished', START.getTime() - 20 * DAY);
    return p;
  };
  const oldPlanner: PlannerState = { ...EMPTY_PLANNER, stationLevels: { lavatory: 3 }, collected: { bolts: 10, nuts: 5 }, keysOwned: ['dorm'] };

  function App({ first, firstBusy }: { first: StartedSeason | null; firstBusy: boolean }) {
    const [p, setP] = useState(oldProgress);
    const [pl, setPl] = useState(oldPlanner);
    const [s, setS] = useState(first);
    const [busy, setB] = useState(firstBusy);
    const mine = useSeasonTurn(s, { progress: p, setProgress: setP, planner: pl, updatePlanner: setPl, events, tracker }, busy, (m) => said.push(m));
    // Handed to the test after every render.
    turn = mine;
    progress = p;
    planner = pl;
    setStarted = setS;
    setBusy = setB;
    return mine.asking ? <StartOver turn={mine} /> : null;
  }
  const mount = (first: StartedSeason | null, busy = false) => act(async () => root.render(<App first={first} firstBusy={busy} />));
  const dialog = () => document.querySelector('[role="dialog"]');
  const press = (text: string) =>
    act(async () => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text)!.click());

  beforeEach(() => {
    vi.useFakeTimers({ now: START.getTime() - 7 * DAY });
    localStorage.clear();
    said.length = 0;
    tracker.holdOld.mockReset();
    tracker.releaseOld.mockReset();
    events.length = 0;
    events.push({ templateId: 'old', status: 'Finished', at: START.getTime() - 20 * DAY });
    setTraderLevels({ levels: { prapor: 4 }, flea: true, set: true });
    replaceTimers([]);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  it('waits for the season, asks, and starts from zero on the click', async () => {
    await mount(kord);
    expect(dialog()).toBeNull();
    expect(readSeason()).toBe(1);

    // It opens; the player had taken a first quest by the time they answer.
    vi.setSystemTime(START.getTime() + DAY);
    events.push({ templateId: 'debut', status: 'Started', at: START.getTime() + DAY / 2 });
    replaceTimers([{ id: 'x', kind: 'upgrade', stationId: 'lavatory', level: 3, label: 'x', startedAt: 0, endsAt: START.getTime() + 2 * DAY }]);
    await act(async () => setStarted(untar));
    expect(dialog()?.textContent).toContain('wipe.turn.body(UNTAR Control)');
    expect(dialog()?.textContent).toContain('wipe.turn.quests(1)');
    expect(dialog()?.textContent).toContain('wipe.turn.items(15)');
    expect(dialog()?.textContent).toContain('wipe.turn.tracker');
    await press('BEAR');
    await press('wipe.turn.go');

    expect(dialog()).toBeNull();
    expect(progress).toMatchObject({ acceptedQuestIds: ['debut'], completedQuestIds: [], playerLevel: 1, faction: 'BEAR', since: START.getTime() });
    expect(planner).toMatchObject({ stationLevels: {}, collected: {}, keysOwned: [], wipeStart: START.getTime() });
    expect(hideoutTimers()).toEqual([]);
    expect(traderLevels().set).toBe(false);
    expect(tracker.holdOld).toHaveBeenCalledTimes(1);
    expect(said).toEqual(['wipe.turn.done(rail.plannerTitle → planner.tabs.summary)']);
    expect(readSeason()).toBe(2);
    expect(turn.offer).toBe(false);
  });

  it('can be taken back, with what was done in between', async () => {
    await mount(kord);
    vi.setSystemTime(START.getTime() + DAY);
    await act(async () => setStarted(untar));
    await press('wipe.turn.go');
    expect(readBefore()?.planner.stationLevels).toEqual({ lavatory: 3 });
    events.push({ templateId: 'debut', status: 'Finished', at: START.getTime() + 2 * DAY });

    vi.setSystemTime(START.getTime() + 3 * DAY);
    const reset = progress.epoch;
    await act(async () => turn.undo!());
    expect(effectiveStatus(progress, 'old')).toBe('complete');
    expect(effectiveStatus(progress, 'debut')).toBe('complete');
    expect(progress.playerLevel).toBe(30);
    // Newer than the start over, so a linked screen takes it.
    expect(progress.epoch).toBeGreaterThan(reset);
    expect(planner.collected).toEqual({ bolts: 10, nuts: 5 });
    expect(traderLevels().levels).toEqual({ prapor: 4 });
    expect(tracker.releaseOld).toHaveBeenCalledTimes(1);
    expect(turn.undo).toBeNull();
    // Not asked again: the answer was given.
    expect(dialog()).toBeNull();
    expect(turn.offer).toBe(true);
  });

  it('the way back lasts two weeks', async () => {
    await mount(kord);
    vi.setSystemTime(START.getTime());
    await act(async () => setStarted(untar));
    await press('wipe.turn.go');
    expect(readBefore(START.getTime() + 13 * DAY)).not.toBeNull();
    expect(readBefore(START.getTime() + 15 * DAY)).toBeNull();
  });

  it('"leave it" is an answer; closing is not', async () => {
    await mount(kord);
    vi.setSystemTime(START.getTime());
    await act(async () => setStarted(untar));
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(dialog()).toBeNull();
    expect(turn.offer).toBe(true);
    expect(readSeason()).toBe(1);

    // The next start asks again.
    await act(async () => root.unmount());
    root = createRoot(host);
    await mount(untar);
    expect(dialog()).not.toBeNull();
    await press('wipe.turn.keep');
    expect(dialog()).toBeNull();
    expect(readSeason()).toBe(2);
    expect(effectiveStatus(progress, 'old')).toBe('complete');
    expect(said).toEqual([]);
  });

  it('never over a raid', async () => {
    writeSeason(1);
    vi.setSystemTime(START.getTime() + DAY);
    await mount(untar, true);
    expect(dialog()).toBeNull();
    await act(async () => setBusy(false));
    expect(dialog()).not.toBeNull();
  });

  it('by hand: from now on, whatever the season', async () => {
    await mount(kord);
    await act(async () => turn.open());
    expect(dialog()?.textContent).toContain('wipe.turn.bodyManual');
    await press('common.cancel');
    expect(dialog()).toBeNull();
    expect(effectiveStatus(progress, 'old')).toBe('complete');

    await act(async () => turn.open());
    const now = Date.now();
    await press('wipe.turn.go');
    expect(progress.since).toBe(now);
    expect(turn.canStartOver).toBe(false);
  });
});
