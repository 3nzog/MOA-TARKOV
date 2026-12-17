import { afterEach, describe, expect, it } from 'vitest';
import L from 'leaflet';
import { getGameToLatLng, leafletBounds, makeCRS, MAPS } from './mapDefs';
import { centerOn, fitMap, zoomForArea } from './centerOn';

const CUSTOMS = '56f40101d2720b2a4d8b45d6';
const FACTORY = '55f2d3fd4bdc2d5f408b4567';
const W = 1476;
const H = 811;

let made: L.Map[] = [];
function mapOf(id: string, rail = 0, side: 'left' | 'right' = 'left'): L.Map {
  const shell = document.createElement('div');
  shell.className = `shell shell--${side}`;
  shell.style.setProperty('--chrome-w', `${rail}px`);
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { value: W });
  Object.defineProperty(el, 'clientHeight', { value: H });
  shell.append(el);
  document.body.append(shell);
  const map = L.map(el, { crs: makeCRS(MAPS[id]), zoomSnap: 0.25, minZoom: -3, maxZoom: 7, fadeAnimation: false, zoomAnimation: false });
  made.push(map);
  fitMap(map, leafletBounds(MAPS[id]));
  return map;
}
const at = (map: L.Map, id: string, x: number, z: number) => map.latLngToContainerPoint(L.latLng(getGameToLatLng(id)!(x, z)));

afterEach(() => {
  made.forEach((m) => m.remove());
  made = [];
  document.body.innerHTML = '';
});

describe('framing the map', () => {
  it('shows the same area on maps drawn at different scales', () => {
    const map = mapOf(CUSTOMS);
    const zoom = zoomForArea(map, CUSTOMS, 400);
    map.setView(map.getCenter(), zoom, { animate: false });
    const metre = at(map, CUSTOMS, 0, 0).distanceTo(at(map, CUSTOMS, 100, 0)) / 100;
    expect(H / metre).toBeGreaterThan(330);
    expect(H / metre).toBeLessThan(480);
  });

  it('never shows less than it could: a small map is shown whole, not shrunk', () => {
    const map = mapOf(FACTORY);
    expect(zoomForArea(map, FACTORY, 1000)).toBeCloseTo(map.getZoom(), 5);
    expect(zoomForArea(map, FACTORY, 100)).toBeGreaterThan(map.getZoom());
  });

  it('keeps the whole map and the player clear of the panel, on either side', () => {
    for (const side of ['left', 'right'] as const) {
      const map = mapOf(CUSTOMS, 420, side);
      const [a, b] = leafletBounds(MAPS[CUSTOMS]).map((p) => map.latLngToContainerPoint(L.latLng(p)).x).sort((m, n) => m - n);
      expect(a).toBeGreaterThan(side === 'left' ? 420 : 0);
      expect(b).toBeLessThan(side === 'left' ? W : W - 420);
      centerOn(map, CUSTOMS, { x: 100, z: 20 }, 3);
      const middle = side === 'left' ? 420 + (W - 420) / 2 : (W - 420) / 2;
      expect(at(map, CUSTOMS, 100, 20).x).toBeCloseTo(middle, -1);
    }
  });
});
