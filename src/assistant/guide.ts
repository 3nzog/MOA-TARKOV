// What to do now, in a raid: the next stop and which way it is, the exit to
// aim for, when to start walking out, and the one thing worth saying first.
// Pure: the facts and the time in, the answer out. Everything here is an
// estimate from your last screenshot (nothing says where you are in between),
// so it always tells how old that is.
import { nearestExit, travelSeconds, type RouteExit, type RouteStop } from '../route/plan';
import type { HeatKind } from '../route/heat';
import { climbTo, turnTo } from '../map/direction';
import type { MapFloor } from '../map/floorClassify';

/** Kept for fights and wrong turns on the way out, like the route does. */
const MARGIN_S = 90;
/** "Start heading back" comes this long before "go now". */
const SOON_MS = 3 * 60_000;
/** You have turned since: after this, only the distance is said. */
export const FACING_MS = 60_000;
/** A position this old is worth a new screenshot. */
export const OLD_PRINT_MS = 5 * 60_000;
/** This close (and on the same floor) is there. */
const HERE_M = 25;

export interface GuidePos {
  x: number;
  y: number;
  z: number;
  rotation: number;
  ts: number;
}

export interface GuideFacts {
  startedAt: number;
  /** Null when nobody knows it (a Scav's raid). */
  endsAt: number | null;
  /** Your latest position of this raid. */
  pos: GuidePos | null;
  /** What is left to do here: the route's stops in its order, or every open one. */
  stops: RouteStop[];
  /** `stops` are in the order of a planned route. */
  planned: boolean;
  /** Your own quest stops on this map, for "you are there". */
  own: RouteStop[];
  exits: RouteExit[];
  /** The exit the route ends at. */
  planExit: RouteExit | null;
  /** The hot place your last position is in. */
  hot: HeatKind | null;
  /** The game's own list of exits was read this raid. */
  exitsRead: boolean;
  /** How many stops are behind you this raid. */
  done: number;
  /** The map's floors, to tell a stop upstairs from one right here. */
  floors?: MapFloor[];
}

/** Somewhere, as seen from your last position. */
export interface Aim {
  metres: number;
  seconds: number;
  /** Degrees to turn (right is positive); null once the screenshot is too old to say. */
  turn: number | null;
  climb: 'up' | 'down' | null;
}
export interface GuideStep {
  stop: RouteStop;
  aim: Aim | null;
}
export interface GuideExit {
  exit: RouteExit;
  aim: Aim | null;
}

export type Advice =
  | { kind: 'leave' }
  | { kind: 'soon'; at: number }
  | { kind: 'hot'; heat: HeatKind }
  | { kind: 'print' }
  | { kind: 'oldPrint'; minutes: number }
  | { kind: 'exits' }
  | { kind: 'done' }
  | { kind: 'nothing' };

export interface Guide {
  /** The stop you are standing at. */
  here: RouteStop | null;
  next: GuideStep | null;
  then: GuideStep[];
  exit: GuideExit | null;
  /** When to start walking out to make it in time. */
  leaveAt: number | null;
  /** The most important first. */
  advice: Advice[];
}

type Target = { x: number; y?: number; z: number };

function aimAt(f: GuideFacts, p: Target, now: number, extra = 0): Aim | null {
  const { pos } = f;
  if (!pos) return null;
  return {
    metres: Math.hypot(p.x - pos.x, p.z - pos.z),
    seconds: travelSeconds(pos, p) + extra,
    turn: now - pos.ts <= FACING_MS ? turnTo(pos, pos.rotation, p) : null,
    climb: p.y === undefined ? null : climbTo(pos, { x: p.x, y: p.y, z: p.z }, f.floors),
  };
}

export function guideAt(f: GuideFacts, now: number): Guide {
  const { pos } = f;
  const near = pos && f.exits.length > 0 ? nearestExit(pos, f.exits) : null;
  const leaveAt = f.endsAt !== null && near ? f.endsAt - (near.s + MARGIN_S) * 1000 : null;
  const leaving = leaveAt !== null && now >= leaveAt;
  const aim = (p: Target, extra?: number) => aimAt(f, p, now, extra);

  const at = pos ? f.own.map((stop) => ({ stop, aim: aim(stop)! })).filter((s) => s.aim.metres <= HERE_M && !s.aim.climb) : [];
  const here = at.sort((a, b) => a.aim.metres - b.aim.metres)[0]?.stop ?? null;

  let steps: GuideStep[] = f.stops.filter((s) => s.id !== here?.id).map((stop) => ({ stop, aim: aim(stop) }));
  if (!f.planned && pos) {
    // No route: what still fits before the raid ends, the closest first.
    const left = f.endsAt === null ? Infinity : (f.endsAt - now) / 1000;
    steps = steps
      .filter((s) => s.aim!.seconds + s.stop.work + nearestExit(s.stop, f.exits).s + MARGIN_S <= left)
      .sort((a, b) => a.aim!.seconds - b.aim!.seconds);
  }
  // Time to go: the way out is the only thing left.
  if (leaving) steps = [];

  const target = leaving || !f.planExit ? (near?.exit ?? f.planExit) : f.planExit;
  const exit = target ? { exit: target, aim: aim(target, target.penalty) } : null;

  const advice: Advice[] = [];
  if (leaving) advice.push({ kind: 'leave' });
  else if (leaveAt !== null && now >= leaveAt - SOON_MS) advice.push({ kind: 'soon', at: leaveAt });
  if (f.hot) advice.push({ kind: 'hot', heat: f.hot });
  if (!pos) advice.push({ kind: 'print' });
  else if (now - pos.ts >= OLD_PRINT_MS) advice.push({ kind: 'oldPrint', minutes: Math.floor((now - pos.ts) / 60_000) });
  if (!f.exitsRead) advice.push({ kind: 'exits' });
  if (!here && steps.length === 0 && !leaving) advice.push({ kind: f.done > 0 ? 'done' : 'nothing' });

  return { here, next: steps[0] ?? null, then: steps.slice(1, 4), exit, leaveAt, advice };
}
