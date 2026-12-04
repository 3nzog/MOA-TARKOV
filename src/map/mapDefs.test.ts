import { describe, expect, it } from 'vitest';
import L from 'leaflet';
import { MAPS, makeCRS, type MapDef } from './mapDefs';

// The CRS turns each point by the map's rotation on the way in and back on the
// way out. cos/sin are worked out once per map; the result must be the very
// same numbers as working them out for every point, as it was done before.
function rotatedPerPoint(latLng: L.LatLng, rotation: number): L.LatLng {
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x = latLng.lng;
  const y = latLng.lat;
  return L.latLng(x * sin + y * cos, x * cos - y * sin);
}

const POINTS: [number, number][] = [
  [0, 0],
  [123.45, -67.89],
  [-307, 698],
  [237, -372],
  [-0.01, 0.02],
  [12345.678, -9876.5],
];

// One map per rotation in use (90 Factory, 180 most maps, 270 The Lab), plus a made-up odd angle.
const rotations = [...new Set(Object.values(MAPS).map((d) => d.rotation)), 37];
const defWith = (rotation: number): MapDef => ({ ...Object.values(MAPS)[0], rotation });

describe('makeCRS rotation', () => {
  it('covers the rotations the maps use', () => {
    expect(rotations).toEqual(expect.arrayContaining([90, 180, 270]));
  });

  for (const rotation of rotations) {
    it(`projects exactly as a per-point rotation would (${rotation} deg)`, () => {
      const crs = makeCRS(defWith(rotation));
      const lonlat = L.Projection.LonLat;
      for (const [lat, lng] of POINTS) {
        const ll = L.latLng(lat, lng);
        // CRS.project/unproject hand straight to the CRS's projection.
        const p = crs.project(ll);
        const want = lonlat.project(rotatedPerPoint(ll, rotation));
        expect(p.x).toBe(want.x);
        expect(p.y).toBe(want.y);

        const back = crs.unproject(p);
        const wantBack = rotatedPerPoint(lonlat.unproject(p), -rotation);
        expect(back.lat).toBe(wantBack.lat);
        expect(back.lng).toBe(wantBack.lng);
        // And the way back lands where it started.
        expect(back.lat).toBeCloseTo(lat, 9);
        expect(back.lng).toBeCloseTo(lng, 9);
      }
    });
  }

  it('places a game point on the same pixel for every real map', () => {
    for (const def of Object.values(MAPS)) {
      const crs = makeCRS(def);
      const ll = L.latLng(-67.89, 123.45);
      const px = crs.latLngToPoint(ll, 2);
      const lonlat = L.Projection.LonLat;
      const t = new L.Transformation(def.transform[0], def.transform[1], -def.transform[2], def.transform[3]);
      const want = t.transform(lonlat.project(rotatedPerPoint(ll, def.rotation)), crs.scale(2));
      expect(px.x).toBe(want.x);
      expect(px.y).toBe(want.y);
    }
  });
});
