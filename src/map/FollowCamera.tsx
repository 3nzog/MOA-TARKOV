// Centers the map on the player whenever a fresh screenshot-driven position
// lands (and after the map auto-switches, since MapContainer remounts per map
// and this effect re-runs with the latest fix). Gated by the user's
// "follow on update" setting; how much of the map shows comes from their slider.

import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import { centerOn, zoomForArea } from "./centerOn";

export interface LivePos {
  x: number;
  y: number;
  z: number;
  rotation: number;
  /** App-side arrival time of the fix (Date.now()). */
  ts: number;
}

// Don't recenter on remounts carrying an old fix (e.g. reopening a map an hour
// later) — only a recent screenshot should move the camera.
const FRESH_WINDOW_MS = 20_000;

export default function FollowCamera({
  mapId,
  pos,
  area,
  enabled,
}: {
  mapId: string;
  pos: LivePos | null;
  /** Metres of the game to show around the player. */
  area: number;
  enabled: boolean;
}) {
  const map = useMap();
  const lastCenteredTsRef = useRef(0);

  useEffect(() => {
    if (!enabled || !pos) return;
    if (pos.ts === lastCenteredTsRef.current) return; // this fix already centered
    if (Date.now() - pos.ts > FRESH_WINDOW_MS) return;
    lastCenteredTsRef.current = pos.ts;
    centerOn(map, mapId, pos, zoomForArea(map, mapId, area));
  }, [map, mapId, pos, area, enabled]);

  return null;
}
