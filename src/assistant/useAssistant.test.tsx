import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { DerivedQuestState } from '../quests/derive';
import type { RouteStop } from '../route/plan';
import type { RaidRoute } from '../route/useRaidRoute';
import type { RaidHistory, RaidRecord } from '../state/raidHistory';
import { useAssistant, type Assistant } from './useAssistant';

const MAP = 'bigmap';
const T0 = 1_800_000_000_000;

const stop = (id: string, x: number, who = ['me']): RouteStop =>
  ({
    id,
    x,
    y: 0,
    z: 0,
    items: [{ task: { id: 'q', name: 'Quest' }, objective: { id, description: id } }],
    who: who.map((w) => ({ id: w, name: w, color: '#fff' })),
    work: 0,
  }) as unknown as RouteStop;

const STOPS = [stop('a', 0), stop('b', 300), stop('mate', 100, ['friend'])];
const own = {
  availableObjectivesByMap: { [MAP]: ['a', 'b'].map((id) => ({ task: { id: 'q' }, objective: { id } })) },
} as unknown as DerivedQuestState;

const last: { a: Assistant | null } = { a: null };
const toggle = vi.fn();
const skip = vi.fn();

interface P {
  live?: RaidRecord | null;
  raids?: RaidRecord[];
  now?: number;
  x?: number | null;
  mapId?: string;
  side?: 'pmc' | 'scav';
  on?: boolean;
}
function Probe({ live = null, raids = [], now = T0, x = null, mapId = MAP, side = 'pmc', on = false }: P) {
  const route = { on, plan: null, questStops: STOPS, exits: [], hotPlace: null, skip } as unknown as RaidRoute;
  const a = useAssistant({
    now,
    history: { raids } as unknown as RaidHistory,
    live,
    raid: live ? { startedAt: live.startedAt ?? T0, endsAt: null } : null,
    side,
    raidMapId: live ? MAP : null,
    mapId,
    route,
    playerPos: x === null ? null : { x, y: 0, z: 0, rotation: 0, ts: T0 + 60_000 },
    own,
    selfId: 'me',
    exitsRead: false,
    checked: new Set(),
    toggleObjective: toggle,
  });
  useEffect(() => {
    last.a = a;
  });
  return null;
}
const LIVE: RaidRecord = { location: MAP, startedAt: T0, endedAt: null };

describe("the assistant's state", () => {
  let root: Root;
  const show = (p: P) => act(() => root.render(<Probe {...p} />));
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    toggle.mockClear();
    skip.mockClear();
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => act(() => root.unmount()));

  it('before, in, and after a raid; the summary goes when put away or after half an hour', () => {
    show({});
    expect(last.a?.phase).toBe('before');
    expect(last.a?.facts).toBeNull();
    show({ live: LIVE });
    expect(last.a?.phase).toBe('raid');
    const ended = { ...LIVE, endedAt: T0 + 20 * 60_000 };
    show({ raids: [ended], now: T0 + 21 * 60_000 });
    expect(last.a?.phase).toBe('after');
    show({ raids: [ended], now: T0 + 51 * 60_000 });
    expect(last.a?.phase).toBe('before');
    show({ raids: [ended], now: T0 + 22 * 60_000 });
    act(() => last.a?.close());
    expect(last.a?.phase).toBe('before');
  });

  it('only your own places are stops, and one you passed by is behind you', () => {
    show({ live: LIVE });
    expect(last.a?.facts?.stops.map((s) => s.id)).toEqual(['a', 'b']);
    show({ live: LIVE, x: 5 });
    expect(last.a?.log.passed).toEqual(['a']);
    expect(last.a?.facts?.stops.map((s) => s.id)).toEqual(['b']);
  });

  it('another map on screen: nothing to say about this raid', () => {
    show({ live: LIVE, x: 5, mapId: 'woods' });
    expect(last.a?.phase).toBe('raid');
    expect(last.a?.facts).toBeNull();
    expect(last.a?.log.passed).toEqual([]);
  });

  it('a Scav is sent to no quest', () => {
    show({ live: LIVE, side: 'scav' });
    expect(last.a?.facts?.stops).toEqual([]);
  });

  it('done ticks the objective and can be undone; skip leaves the route too', () => {
    show({ live: LIVE, on: true });
    act(() => last.a?.done(STOPS[0]));
    expect(toggle).toHaveBeenCalledWith('a');
    expect(last.a?.log.done).toEqual(['a']);
    act(() => last.a?.undo('a'));
    expect(last.a?.log.done).toEqual([]);
    act(() => last.a?.skip(STOPS[1]));
    expect(last.a?.log.skipped).toEqual(['b']);
    expect(skip).toHaveBeenCalledWith('b');
  });

  it('restarting the app in a raid keeps what was done', () => {
    show({ live: LIVE });
    act(() => last.a?.done(STOPS[0]));
    act(() => root.unmount());
    root = createRoot(document.createElement('div'));
    show({ live: LIVE });
    expect(last.a?.log.done).toEqual(['a']);
    show({ live: { ...LIVE, startedAt: T0 + 3_600_000 } });
    expect(last.a?.log.done).toEqual([]);
  });
});
