// Takes the map to one place (a stop or an exit picked in the assistant or in
// the search): once per request, in the part of the map you can see.
import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import { centerOn, zoomForArea } from './centerOn';

export interface FlyTarget {
  /** Counts up: the same place asked for again flies again. */
  n: number;
  mapId: string;
  x: number;
  z: number;
}

/** `area`: metres to show around it (you stay closer when you already are). */
export default function FlyTo({ mapId, target, area }: { mapId: string; target: FlyTarget | null; area: number }) {
  const map = useMap();
  const done = useRef(0);
  useEffect(() => {
    if (!target || target.mapId !== mapId || done.current === target.n) return;
    done.current = target.n;
    centerOn(map, mapId, target, Math.max(map.getZoom(), zoomForArea(map, mapId, area)));
  }, [map, mapId, target, area]);
  return null;
}
