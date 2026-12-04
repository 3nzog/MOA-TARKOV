import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, useEffect, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { DerivedQuestState } from '../quests/derive';
import type { Poi } from '../poi/types';
import type { PlayerPos } from '../app/useGameEvents';
import type { ComputeInput } from './compute';
import { useRaidRoute, type RaidRoute, type RouteSquad } from './useRaidRoute';
import { DEFAULT_ROUTE_PREFS, setRoutePrefs } from './routePrefs';

// The route is planned again only when where it leaves from (or what it plans
// for) changes: not at every squad message, nor at a second screenshot taken
// on the same spot. Each plan is a full run of the planner in the worker.

const h = vi.hoisted(() => ({ plans: [] as ComputeInput[] }));
vi.mock('./routeClient', () => ({
  computeInBackground: (input: ComputeInput) => {
    h.plans.push(input);
    return Promise.resolve([]);
  },
}));
// Loot, prices and place names are not what this is about: none, at once.
vi.mock('./routeData', () => ({ loadRouteData: () => Promise.resolve({ loot: null, prices: {}, labels: {} }) }));

const POIS: Poi[] = [];
const tierOf = () => 'mine' as const;
const RAID = { startedAt: Date.now() - 30_000, endsAt: null };
const MEMBERS = [
  { id: 'me', name: 'Eu', colorId: 'blue' },
  { id: 'mate', name: 'Ana', colorId: 'red' },
];
const HIDDEN: Record<string, boolean> = {};
const MATE_STATES: Record<string, DerivedQuestState> = { mate: { availableObjectivesByMap: {} } as unknown as DerivedQuestState };

/** The squad as one message leaves it: the mate at `at` (a new object every time, as the squad context does). */
const squadWith = (at: { x: number; z: number } | null): RouteSquad => ({
  inSquad: true,
  selfId: 'me',
  members: MEMBERS,
  positions: at ? { mate: { payload: { mapId: 'bigmap', x: at.x, z: at.z }, ts: Date.now() } } : {},
  hiddenQuests: HIDDEN,
});
/** A screenshot's position (a new object every time). */
const shot = (x: number, z: number): PlayerPos => ({ x, y: 0, z, rotation: 0, ts: Date.now() });

const last: { route: RaidRoute | null } = { route: null };
function Probe({ squad, playerPos, mateStates = MATE_STATES }: { squad: RouteSquad; playerPos: PlayerPos | null; mateStates?: Record<string, DerivedQuestState> }) {
  const route = useRaidRoute({
    mapId: 'bigmap',
    own: null,
    mateStates,
    squad,
    selfName: 'Eu',
    selfColor: '#ffffff',
    playerPos,
    raid: RAID,
    pois: POIS,
    tierOf,
  });
  useEffect(() => {
    last.route = route;
  });
  return null;
}

describe('useRaidRoute plans again only for a new start', () => {
  let root: Root;
  const show = async (el: ReactElement) => {
    await act(async () => root.render(el));
  };
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    h.plans = [];
    last.route = null;
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    setRoutePrefs({ ...DEFAULT_ROUTE_PREFS });
  });

  it('party off: squad messages change nothing', async () => {
    setRoutePrefs({ on: true, party: false, goal: 'quests' });
    const me = shot(10, 20);
    await show(<Probe squad={squadWith({ x: 100, z: 100 })} playerPos={me} />);
    expect(last.route?.ready).toBe(true);
    const n = h.plans.length;
    expect(n).toBeGreaterThan(0);
    for (let i = 1; i <= 5; i++) await show(<Probe squad={squadWith({ x: 100 + 10 * i, z: 100 })} playerPos={me} />);
    // A squadmate's quests changing does not count either.
    await show(<Probe squad={squadWith({ x: 160, z: 100 })} playerPos={me} mateStates={{ ...MATE_STATES }} />);
    expect(h.plans.length).toBe(n);
    expect(last.route?.mates).toEqual([]);
  });

  it('a second screenshot on the same spot keeps the plan; moving plans again', async () => {
    setRoutePrefs({ on: true, goal: 'quests' });
    await show(<Probe squad={squadWith(null)} playerPos={shot(10, 20)} />);
    const n = h.plans.length;
    expect(h.plans.at(-1)?.start).toEqual({ x: 10, z: 20 });
    const before = last.route?.start;
    await show(<Probe squad={squadWith(null)} playerPos={shot(10, 20)} />);
    expect(h.plans.length).toBe(n);
    expect(last.route?.start).toBe(before);
    await show(<Probe squad={squadWith(null)} playerPos={shot(40.25, 20)} />);
    expect(h.plans.length).toBe(n + 1);
    expect(h.plans.at(-1)?.start).toEqual({ x: 40.25, z: 20 });
  });

  it('party on, leaving from your own position: squadmates moving do not re-plan', async () => {
    setRoutePrefs({ on: true, party: true, goal: 'quests' });
    const me = shot(10, 20);
    await show(<Probe squad={squadWith({ x: 100, z: 100 })} playerPos={me} />);
    expect(last.route?.startSource).toBe('self');
    const n = h.plans.length;
    for (let i = 1; i <= 5; i++) await show(<Probe squad={squadWith({ x: 100 + 10 * i, z: 100 })} playerPos={me} />);
    expect(h.plans.length).toBe(n);
    expect(last.route?.mates.map((m) => m.id)).toEqual(['mate']);
  });

  it('party on, leaving from the squad: the same position again keeps the plan; a move plans again', async () => {
    setRoutePrefs({ on: true, party: true, goal: 'quests' });
    await show(<Probe squad={squadWith({ x: 100.5, z: -7.25 })} playerPos={null} />);
    expect(last.route?.startSource).toBe('party');
    expect(h.plans.at(-1)?.start).toEqual({ x: 100.5, z: -7.25 });
    const n = h.plans.length;
    // The same fix sent again (a resend, a new symbol): nothing to plan.
    await show(<Probe squad={squadWith({ x: 100.5, z: -7.25 })} playerPos={null} />);
    expect(h.plans.length).toBe(n);
    await show(<Probe squad={squadWith({ x: 130, z: -7.25 })} playerPos={null} />);
    expect(h.plans.length).toBe(n + 1);
    expect(h.plans.at(-1)?.start).toEqual({ x: 130, z: -7.25 });
  });
});
