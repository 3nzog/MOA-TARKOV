import { describe, expect, it } from 'vitest';
import L from 'leaflet';
import { getGameToLatLng, getMapDef, makeCRS, SUPPORTED_MAP_NAMES } from './mapDefs';
import { headingOffset } from './headingOffset';
import { headingAngle } from '../minimap/protocol';

const turn = (deg: number) => ((deg % 360) + 360) % 360;
/** Between two angles, the short way round. */
const apart = (a: number, b: number) => Math.min(turn(a - b), turn(b - a));

describe('the heading arrow', () => {
  it('points where a step forward goes, on every map', () => {
    for (const [mapId, name] of Object.entries(SUPPORTED_MAP_NAMES)) {
      const def = getMapDef(mapId)!;
      const crs = makeCRS(def);
      const at = getGameToLatLng(mapId)!;
      const pixel = (x: number, z: number) => crs.latLngToPoint(L.latLng(at(x, z)), 4);
      for (const yaw of [0, 30, 90, 145, 180, -90, -20]) {
        // The game's yaw: 0 looks along +z, 90 along +x.
        const rad = (yaw * Math.PI) / 180;
        const from = pixel(10, 20);
        const to = pixel(10 + 50 * Math.sin(rad), 20 + 50 * Math.cos(rad));
        const drawn = (Math.atan2(to.x - from.x, from.y - to.y) * 180) / Math.PI;
        expect(apart(drawn, yaw + headingOffset(mapId, 10, 20)), `${name} ${yaw}`).toBeLessThan(0.5);
        expect(apart(drawn, headingAngle(yaw, def.rotation)), `${name} ${yaw} (small maps)`).toBeLessThan(0.5);
      }
    }
  });
});
