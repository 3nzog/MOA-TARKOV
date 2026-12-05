// Renders one colored, heading-aware dot per squadmate whose latest position is
// on the map currently being viewed. Mirrors PlayerMarker's CRS/rotation
// pipeline, tinted per member. Off-map teammates aren't shown; stale positions
// fade. A 15s tick re-evaluates staleness as time passes.

import { useEffect, useMemo, useRef, useState } from "react";
import { Marker } from "react-leaflet";
import L from "leaflet";
import { getGameToLatLng } from "./mapDefs";
import { headingOffset } from "./headingOffset";
import { useArtStore } from "./artCalibration";
import { useSquad } from "../squad/useSquad";
import type { MemberPosition } from "../squad/SquadContext";
import { hexForColorId, type SquadMember } from "../../shared/squadProtocol";
import { knownSymbol, markerHtml } from "../squad/symbols";
import { POSITION_RESEND_MAX_MS } from "../squad/SquadContext";

// Staleness is CONTINUOUS: the pointer's opacity eases down as the position
// ages (fresh → ghost), driven by a --staleness custom property set on the
// live DOM element — the icon itself is stable per name+color (no DOM swaps).
// Tuned per Moacir (2026-06-12): solid for 5s, then fade to the 30% ghost
// floor by 30s — a squadmate pointer should read as outdated FAST.
const STALE_FADE_START_MS = 5_000; // fully solid until here
const STALE_FADE_FULL_MS = 30_000; // ghost (30% opacity, set in CSS) here

function stalenessOf(ageMs: number): number {
  const t = (ageMs - STALE_FADE_START_MS) / (STALE_FADE_FULL_MS - STALE_FADE_START_MS);
  return Math.min(1, Math.max(0, t));
}

function makeIcon(name: string, hex: string, symbol: string | null): L.DivIcon {
  const safe = name.replace(/[<>&"]/g, "");
  return L.divIcon({
    className: "tc-squadmate-marker",
    html:
      `<div class="tc-squadmate" style="--c:${hex}">` +
      markerHtml(symbol, hex, {
        ping: `<div class="tc-squadmate-ping"></div>`,
        after: `<div class="tc-squadmate-name">${safe}</div>`,
      }) +
      `</div>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

function SquadmateMarker({
  member,
  pos,
  toLatLng,
  mapRotation,
  now,
}: {
  member: SquadMember;
  pos: MemberPosition;
  toLatLng: (x: number, z: number) => [number, number];
  mapRotation: number;
  now: number;
}) {
  const markerRef = useRef<L.Marker | null>(null);
  const hex = hexForColorId(member.colorId);
  const symbol = knownSymbol(pos.payload.symbol);
  const icon = useMemo(() => makeIcon(member.name, hex, symbol), [member.name, hex, symbol]);

  // Turn the cone + pointer to the member's heading. The CRS bakes in the map's
  // own rotation for positions, but the CSS rotation is screen-space, so add it
  // here (same correction PlayerMarker applies).
  useEffect(() => {
    const el = markerRef.current?.getElement();
    const dir = el?.querySelector<HTMLElement>(".tc-mk__dir");
    if (dir) dir.style.transform = `rotate(${pos.payload.rotation + mapRotation}deg)`;
  }, [pos.payload.rotation, mapRotation, icon]);

  // Staleness fade + fresh-update pulse on the live element. A FRESH position
  // (pos.ts changed) snaps the pointer back to solid INSTANTLY — the slow ease is
  // kept only for AGING (tick-driven), so a real update reads as alive at once
  // instead of crawling back to full over 2.5s — and fires a one-shot pulse.
  const prevTsRef = useRef(0);
  useEffect(() => {
    const root = markerRef.current?.getElement()?.querySelector<HTMLElement>(".tc-squadmate");
    if (!root) return;
    const staleness = String(stalenessOf(now - pos.ts));
    // New AND recent: a position re-sent on a join (with its age) does not ping.
    const fresh = pos.ts !== prevTsRef.current && now - pos.ts < STALE_FADE_START_MS;
    prevTsRef.current = pos.ts;
    if (!fresh) {
      root.style.setProperty("--staleness", staleness);
      return;
    }
    // Fresh position: kill the ease for this one commit so it snaps to solid,
    // then restore it for the subsequent aging fade.
    root.style.transition = "none";
    root.style.setProperty("--staleness", staleness);
    void root.offsetWidth; // commit the snap before re-enabling the transition
    root.style.transition = "";
    // One-shot pulse (reuses @keyframes tc-ping) — restart it via reflow.
    const ping = root.querySelector<HTMLElement>(".tc-squadmate-ping");
    if (ping) {
      ping.classList.remove("is-pinging");
      void ping.offsetWidth;
      ping.classList.add("is-pinging");
    }
  }, [now, pos.ts, icon]);

  return (
    <Marker
      ref={(m) => {
        markerRef.current = m;
      }}
      position={toLatLng(pos.payload.x, pos.payload.z)}
      icon={icon}
      interactive={false}
      keyboard={false}
      zIndexOffset={900}
    />
  );
}

/** `hide`: a member not drawn (this player's own game PC, already the self marker). */
export default function SquadmateLayer({ mapId, hide = null }: { mapId: string; hide?: string | null }) {
  const squad = useSquad();
  const toLatLng = getGameToLatLng(mapId);
  useArtStore();

  // Tick so staleness fades update over time even without new messages. 2.5s
  // steps + a matching CSS opacity transition read as a continuous fade over
  // the (now short) 5s→30s ramp.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 2_500);
    return () => clearInterval(t);
  }, []);

  if (!toLatLng) return null;

  return (
    <>
      {squad.members.map((m) => {
        if (m.id === squad.selfId || m.id === hide) return null; // own dot is PlayerMarker
        const pos = squad.positions[m.id];
        if (!pos || pos.payload.mapId !== mapId) return null;
        // A dot older than 10 min is not where the mate is: gone, not a ghost.
        if (now - pos.ts > POSITION_RESEND_MAX_MS) return null;
        return (
          <SquadmateMarker
            key={m.id}
            member={m}
            pos={pos}
            toLatLng={toLatLng}
            mapRotation={headingOffset(mapId, pos.payload.x, pos.payload.z)}
            now={now}
          />
        );
      })}
    </>
  );
}
