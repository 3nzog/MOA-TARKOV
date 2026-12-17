import L from 'leaflet';
import { getGameToLatLng } from './mapDefs';

/**
 * Centres the map on a place of the game, in the part of it you can see: in
 * the floating layout the rail covers one side (--chrome-w on .shell says how much).
 */
export function centerOn(map: L.Map, mapId: string, p: { x: number; z: number }, zoom: number): void {
  const toLatLng = getGameToLatLng(mapId);
  if (!toLatLng) return;
  const shell = map.getContainer().closest<HTMLElement>('.shell');
  const covered = shell ? parseFloat(getComputedStyle(shell).getPropertyValue('--chrome-w')) || 0 : 0;
  const shift = shell?.classList.contains('shell--right') ? covered / 2 : -covered / 2;
  const target = L.latLng(toLatLng(p.x, p.z));
  const center = covered ? map.unproject(map.project(target, zoom).add([shift, 0]), zoom) : target;
  map.setView(center, zoom, { animate: true, duration: 0.5 });
}
