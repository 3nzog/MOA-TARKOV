// What a heading arrow adds to the player's yaw on the main map: the map is
// drawn turned counter-clockwise by its own rotation, so that comes off (on
// Factory, 90, and The Lab, 270, adding it pointed the arrow backwards), plus,
// on a calibrated hand-made map, how much that picture is turned.
import { canonicalMapId } from './canonicalMap';
import { getMapDef } from './mapDefs';
import { activeArt, headingDelta } from './artCalibration';

export function headingOffset(mapId: string, x: number, z: number): number {
  const rotation = getMapDef(mapId)?.rotation ?? 0;
  const art = activeArt(canonicalMapId(mapId));
  return art ? headingDelta(art.H, x, z, rotation) - rotation : -rotation;
}
