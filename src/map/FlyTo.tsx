// Takes the map to one place (a stop or an exit picked in the assistant, a
// result of the search): once per request, in the part of the map you can see.
// A ring marks the spot for a few seconds: what was asked for may have no
// marker of its own (a door, a quest not taken yet).
import { useEffect } from 'react';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { centerOn, zoomForArea } from './centerOn';
import { getGameToLatLng } from './mapDefs';

export interface FlyTarget {
  mapId: string;
  x: number;
  z: number;
}

const RING = L.divIcon({ className: 'fly-mark', iconSize: [56, 56], iconAnchor: [28, 28], html: '<i></i><i></i>' });
/** As long as the ring's animation (map.css). */
const RING_MS = 6_000;

// The request already served: a map opened again does not fly there again.
let served: FlyTarget | null = null;

/** `area`: metres to show around it (you stay closer when you already are). Each request is a new object. */
export default function FlyTo({ mapId, target, area }: { mapId: string; target: FlyTarget | null; area: number }) {
  const map = useMap();
  useEffect(() => {
    if (!target || target.mapId !== mapId || served === target) return;
    served = target;
    centerOn(map, mapId, target, Math.max(map.getZoom(), zoomForArea(map, mapId, area)));
    const toLatLng = getGameToLatLng(mapId);
    if (!toLatLng) return;
    const ring = L.marker(toLatLng(target.x, target.z), { icon: RING, interactive: false, keyboard: false, zIndexOffset: 800 }).addTo(map);
    window.setTimeout(() => ring.remove(), RING_MS);
  }, [map, mapId, target, area]);
  return null;
}
