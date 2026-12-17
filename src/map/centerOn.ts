import L from 'leaflet';
import { canonicalMapId } from './canonicalMap';
import { getGameToLatLng, leafletBounds, MAPS } from './mapDefs';

// In the floating layout the rail covers one side of the map; --chrome-w on
// .shell says how much. Everything here works with the part you can see.
function covered(map: L.Map): { left: number; right: number } {
  const shell = map.getContainer().closest<HTMLElement>('.shell');
  const w = shell ? parseFloat(getComputedStyle(shell).getPropertyValue('--chrome-w')) || 0 : 0;
  return shell?.classList.contains('shell--right') ? { left: 0, right: w } : { left: w, right: 0 };
}

/** Room left around the map when all of it is shown. */
const MARGIN = 16;

/** Shows the whole map, beside the rail and not under it. */
export function fitMap(map: L.Map, bounds: L.LatLngBoundsExpression): void {
  const c = covered(map);
  map.fitBounds(bounds, {
    animate: false,
    paddingTopLeft: [c.left + MARGIN, MARGIN],
    paddingBottomRight: [c.right + MARGIN, MARGIN],
  });
}

/**
 * The zoom that shows `metres` of the game across the shorter side of what you
 * see. The maps are drawn at very different scales (a zoom level that frames a
 * room on Factory shows all of Woods), so "how near" is asked in metres. Never
 * farther than the whole map.
 */
export function zoomForArea(map: L.Map, mapId: string, metres: number): number {
  const toLatLng = getGameToLatLng(mapId);
  const def = MAPS[canonicalMapId(mapId)];
  if (!toLatLng || !def) return map.getZoom();
  const at = (x: number, z: number) => map.project(L.latLng(toLatLng(x, z)), 0);
  const o = at(0, 0);
  // Pixels per metre at zoom 0, along both axes (a hand-made map may differ).
  const scale = (o.distanceTo(at(100, 0)) + o.distanceTo(at(0, 100))) / 200;
  const size = map.getSize();
  const c = covered(map);
  const side = Math.max(120, Math.min(size.x - c.left - c.right, size.y));
  const whole = map.getBoundsZoom(leafletBounds(def), false, L.point(c.left + c.right + 2 * MARGIN, 2 * MARGIN));
  const zoom = Math.log2(side / metres / scale);
  return Math.min(map.getMaxZoom(), Math.max(zoom, Number.isFinite(whole) ? whole : zoom));
}

/** Centres the map on a place of the game, in the part of it you can see. */
export function centerOn(map: L.Map, mapId: string, p: { x: number; z: number }, zoom: number): void {
  const toLatLng = getGameToLatLng(mapId);
  if (!toLatLng) return;
  const c = covered(map);
  const shift = (c.right - c.left) / 2;
  const target = L.latLng(toLatLng(p.x, p.z));
  const center = shift ? map.unproject(map.project(target, zoom).add([shift, 0]), zoom) : target;
  map.setView(center, zoom, { animate: true, duration: 0.5 });
}
