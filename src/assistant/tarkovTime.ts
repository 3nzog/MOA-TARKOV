// What time it is inside the game. Its clock runs 7 times as fast as ours and
// has two halves, 12 hours apart (the two times offered before a raid). A few
// places keep their own hour.
import { canonicalMapId } from '../map/canonicalMap';

const RATE = 7;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Factory, The Lab, The Labyrinth: the same light whatever the clock says. */
const FIXED = new Set(['55f2d3fd4bdc2d5f408b4567', '5b0fc42d86f7744a585f9105', '6733700029c367a3d40b02af']);

/** The two times a raid can be started at now, in minutes since the game's midnight. */
export function gameTimes(now: number): [number, number] {
  const first = (3 * HOUR + now * RATE) % DAY;
  const minutes = Math.floor(first / 60_000);
  return [minutes, (minutes + 12 * 60) % (24 * 60)];
}

export const hasGameTime = (mapId: string): boolean => !FIXED.has(canonicalMapId(mapId));

export function hhmm(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Dark enough for night vision: from about 22:00 to 05:30. */
export const isNight = (minutes: number): boolean => minutes >= 22 * 60 || minutes < 5.5 * 60;
