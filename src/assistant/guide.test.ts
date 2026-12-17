import { describe, expect, it } from 'vitest';
import type { RouteExit, RouteStop } from '../route/plan';
import { bearing, climbTo, roundMetres, sideOf, turnTo } from '../map/direction';
import type { MapFloor } from '../map/floorClassify';
import { guideAt, type GuideFacts } from './guide';
import { gameTimes, hasGameTime, hhmm, isNight } from './tarkovTime';

const MIN = 60_000;
const stop = (id: string, x: number, z: number, y = 0): RouteStop =>
  ({ id, x, y, z, work: 30, who: [], items: [{ task: { id: `t${id}`, name: `Quest ${id}` }, objective: { id, type: 'visit', description: `Do ${id}` } }] }) as unknown as RouteStop;
const exit = (id: string, x: number, z: number, penalty = 0): RouteExit => ({ id, label: id, x, z, penalty });
/** A house with a second floor, from 4 m up, around the origin. */
const FLOORS: MapFloor[] = [
  { id: 'second', name: '2nd', extents: [{ heightMin: 4, heightMax: 20, bounds: [{ xMin: -20, xMax: 20, zMin: -20, zMax: 20 }] }] },
  { id: 'ground', name: 'Ground' },
];
const START = 1_000_000_000;
const facts = (over: Partial<GuideFacts> = {}): GuideFacts => ({
  startedAt: START,
  endsAt: START + 40 * MIN,
  pos: { x: 0, y: 0, z: 0, rotation: 0, ts: START + MIN },
  stops: [],
  planned: false,
  own: [],
  exits: [exit('gate', 0, 300), exit('river', -900, 0)],
  planExit: null,
  hot: null,
  exitsRead: true,
  done: 0,
  ...over,
});
const kinds = (f: GuideFacts, now: number) => guideAt(f, now).advice.map((a) => a.kind);

describe('which way', () => {
  it('turns from where the screenshot looks, whatever the map', () => {
    const me = { x: 10, z: 10 };
    expect(bearing(me, { x: 10, z: 50 })).toBe(0);
    expect(turnTo(me, 0, { x: 50, z: 10 })).toBe(90);
    expect(turnTo(me, 90, { x: 50, z: 10 })).toBe(0);
    expect(turnTo(me, 90, { x: 10, z: 50 })).toBe(-90);
    expect(Math.abs(turnTo(me, 0, { x: 10, z: -50 }))).toBe(180);
    // The game's yaw goes from -180 to 180.
    expect(turnTo(me, -170, { x: 10, z: -50 })).toBeCloseTo(-10, 6);
  });

  it('says it in eight ways, and the metres without false precision', () => {
    expect([0, 20, 40, 90, 135, 180, -180, -90, -30].map(sideOf)).toEqual(['front', 'front', 'frontRight', 'right', 'backRight', 'back', 'back', 'left', 'frontLeft']);
    expect([3, 44, 187, 260, 333, 740].map(roundMetres)).toEqual([10, 40, 190, 250, 350, 700]);
    const at = (y: number, x = 0) => ({ x, y, z: 0 });
    expect([climbTo(at(0), at(6), FLOORS), climbTo(at(6), at(0), FLOORS), climbTo(at(0), at(3), FLOORS)]).toEqual(['up', 'down', null]);
    // Tall zones out of any building, and maps without floors: height alone says nothing.
    expect([climbTo(at(0, 90), at(9, 90), FLOORS), climbTo(at(0), at(9), undefined)]).toEqual([null, null]);
  });
});

describe('what to do now', () => {
  it('without a route: the closest stop first, then the others', () => {
    const g = guideAt(facts({ stops: [stop('far', 400, 0), stop('near', 0, 100)] }), START + 2 * MIN);
    expect(g.next?.stop.id).toBe('near');
    expect(g.next?.aim).toMatchObject({ metres: 100, turn: 0, climb: null });
    expect(g.then.map((s) => s.stop.id)).toEqual(['far']);
  });

  it('with a route: its order and its exit', () => {
    const g = guideAt(facts({ stops: [stop('far', 400, 0), stop('near', 0, 100)], planned: true, planExit: exit('car', 500, 0) }), START + 2 * MIN);
    expect(g.next?.stop.id).toBe('far');
    expect(g.exit?.exit.id).toBe('car');
  });

  it('leaves out what no longer fits before the raid ends', () => {
    // 400 m there, 500 back to the gate, with 5 minutes left: no.
    const f = facts({ stops: [stop('far', 400, 0)], pos: { x: 0, y: 0, z: 0, rotation: 0, ts: START + 35 * MIN } });
    expect(guideAt(f, START + 35 * MIN).next).toBeNull();
    expect(guideAt(f, START + 5 * MIN).next?.stop.id).toBe('far');
  });

  it('knows when you are at the place, and only on its floor', () => {
    const own = [stop('here', 5, 5), stop('above', 3, 3, 6)];
    const g = guideAt(facts({ own, stops: own, floors: FLOORS }), START + 2 * MIN);
    expect(g.here?.id).toBe('here');
    expect(g.next?.stop.id).toBe('above');
    expect(g.next?.aim?.climb).toBe('up');
  });

  it('says when to go: the walk to the nearest exit and a margin', () => {
    // 300 m to the gate: 122 s of walking, plus 90.
    const f = facts({ stops: [stop('a', 0, 100)] });
    const g = guideAt(f, START + 2 * MIN);
    expect(Math.round((f.endsAt! - g.leaveAt!) / 1000)).toBe(212);
    const at = (left: number) => kinds({ ...f, pos: { ...f.pos!, ts: f.endsAt! - left * 1000 } }, f.endsAt! - left * 1000)[0];
    expect(at(600)).toBeUndefined();
    expect(at(350)).toBe('soon');
    expect(at(200)).toBe('leave');
    expect(guideAt(f, f.endsAt! - 100_000).next).toBeNull();
  });

  it('a Scav has no clock: the exit, and no "leave now"', () => {
    const g = guideAt(facts({ endsAt: null, stops: [stop('a', 0, 100)] }), START + 90 * MIN);
    expect(g.leaveAt).toBeNull();
    expect(g.exit?.exit.id).toBe('gate');
    expect(g.next?.stop.id).toBe('a');
  });

  it('asks for a screenshot before the first one, and again when it is old', () => {
    expect(kinds(facts({ pos: null, stops: [stop('a', 0, 100)] }), START + MIN)).toEqual(['print']);
    expect(guideAt(facts({ pos: null, stops: [stop('a', 0, 100)] }), START + MIN).next?.aim).toBeNull();
    expect(guideAt(facts({ stops: [stop('a', 0, 100)] }), START + 8 * MIN).advice).toEqual([{ kind: 'oldPrint', minutes: 7 }]);
  });

  it('stops saying which way once you have surely turned', () => {
    const f = facts({ stops: [stop('a', 0, 100)] });
    expect(guideAt(f, START + MIN + 30_000).next?.aim?.turn).toBe(0);
    expect(guideAt(f, START + MIN + 90_000).next?.aim?.turn).toBeNull();
  });

  it('asks for the exits list, and says when there is nothing left', () => {
    expect(kinds(facts({ exitsRead: false }), START + 2 * MIN)).toEqual(['exits', 'nothing']);
    expect(kinds(facts({ done: 2 }), START + 2 * MIN)).toEqual(['done']);
    expect(kinds(facts({ hot: 'spawn', stops: [stop('a', 0, 100)] }), START + 2 * MIN)).toEqual(['hot']);
  });

  it('works before anything is known about the map', () => {
    const g = guideAt(facts({ pos: null, exits: [], exitsRead: false }), START + MIN);
    expect(g).toMatchObject({ here: null, next: null, then: [], exit: null, leaveAt: null });
  });
});

describe('the clock inside the game', () => {
  it('runs 7 times as fast, in two halves', () => {
    const [a, b] = gameTimes(1797524860_000);
    expect([hhmm(a), hhmm(b)]).toEqual(['22:13', '10:13']);
    const [later] = gameTimes(1797524860_000 + MIN);
    expect((later - a + 1440) % 1440).toBe(7);
    expect([isNight(a), isNight(b)]).toEqual([true, false]);
  });

  it('means nothing on the maps with their own light', () => {
    expect(hasGameTime('55f2d3fd4bdc2d5f408b4567')).toBe(false);
    expect(hasGameTime('59fc81d786f774390775787e')).toBe(false); // Factory at night
    expect(hasGameTime('56f40101d2720b2a4d8b45d6')).toBe(true);
  });
});
