// Where something is from where the player stands, in the player's own terms:
// metres, which way to turn, a floor up or down. Worked out in the game's
// coordinates (x, z and the yaw of the screenshot), so how a map is drawn
// never enters.
import { classifyMarker, type MapFloor } from './floorClassify';

export interface Spot {
  x: number;
  z: number;
}

/** Degrees clockwise from the game's +z to the way from a to b, 0-360. */
export function bearing(a: Spot, b: Spot): number {
  return ((Math.atan2(b.x - a.x, b.z - a.z) * 180) / Math.PI + 360) % 360;
}

/** How far to turn to face b, looking at `yaw` from a: -180 to 180, right is positive. */
export function turnTo(a: Spot, yaw: number, b: Spot): number {
  return (((bearing(a, b) - yaw) % 360) + 540) % 360 - 180;
}

export type Side = 'front' | 'frontRight' | 'right' | 'backRight' | 'back' | 'backLeft' | 'left' | 'frontLeft';
const SIDES: readonly Side[] = ['front', 'frontRight', 'right', 'backRight', 'back', 'backLeft', 'left', 'frontLeft'];

export function sideOf(turn: number): Side {
  return SIDES[Math.round(((turn + 360) % 360) / 45) % 8];
}

/**
 * Metres as they are said: steps of 10 up to 200, 50 up to 500, 100 beyond.
 * Anything finer is noise (a straight line, from a print of a moment ago).
 */
export function roundMetres(m: number): number {
  if (m < 200) return Math.max(10, Math.round(m / 10) * 10);
  if (m < 500) return Math.round(m / 50) * 50;
  return Math.round(m / 100) * 100;
}

export interface Place extends Spot {
  y: number;
}

/**
 * Whether b is on another floor, by the map's own floors (the ones its pins
 * use). A plain difference of height would not do: a quest's place is the
 * middle of a zone that can be several metres tall.
 */
export function climbTo(a: Place, b: Place, floors: MapFloor[] | undefined): 'up' | 'down' | null {
  if (!floors || floors.length === 0) return null;
  if (classifyMarker(a.x, a.y, a.z, floors) === classifyMarker(b.x, b.y, b.z, floors)) return null;
  return b.y > a.y ? 'up' : 'down';
}
