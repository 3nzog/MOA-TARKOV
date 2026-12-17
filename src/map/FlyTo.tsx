// Takes the map to one place (a stop or an exit picked in the assistant or in
// the search): once per request, in the part of the map you can see.
import { useEffect, useRef } from 'react';
import { useMap } from 'react-leaflet';
import { centerOn } from './centerOn';

export interface FlyTarget {
  /** Counts up: the same place asked for again flies again. */
  n: number;
  mapId: string;
  x: number;
  z: number;
}

/** `zoom`: near enough to read the place (kept when you are already closer). */
export default function FlyTo({ mapId, target, zoom }: { mapId: string; target: FlyTarget | null; zoom: number }) {
  const map = useMap();
  const done = useRef(0);
  useEffect(() => {
    if (!target || target.mapId !== mapId || done.current === target.n) return;
    done.current = target.n;
    centerOn(map, mapId, target, Math.max(map.getZoom(), zoom));
  }, [map, mapId, target, zoom]);
  return null;
}
