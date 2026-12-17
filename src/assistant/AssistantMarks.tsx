// The assistant's two targets on the map, while no route is drawn: a ring on
// the next stop and one on the exit, so the place in the text is easy to find.
import { useMemo } from 'react';
import { Marker, Polyline } from 'react-leaflet';
import L from 'leaflet';
import { getGameToLatLng } from '../map/mapDefs';
import type { GuideFacts } from './guide';
import { useGuide } from './useGuide';

const icon = (kind: 'next' | 'exit') => L.divIcon({ className: `as-mark as-mark--${kind}`, iconSize: [40, 40], iconAnchor: [20, 20], html: '<i></i>' });
const NEXT = icon('next');
const EXIT = icon('exit');
const LINE: L.PathOptions = { color: 'var(--accent)', weight: 2, opacity: 0.75, dashArray: '2 7', lineCap: 'round', interactive: false };

export default function AssistantMarks({ facts, mapId }: { facts: GuideFacts; mapId: string }) {
  // The targets change with a screenshot or a click, hardly with the clock.
  const { guide } = useGuide(facts, 5000);
  const toLatLng = useMemo(() => getGameToLatLng(mapId), [mapId]);
  if (!guide || !toLatLng || facts.planned) return null;
  const leaving = guide.advice[0]?.kind === 'leave';
  const stop = leaving ? null : (guide.next?.stop ?? null);
  const exit = guide.exit?.exit ?? null;
  const goal = stop ?? exit;
  return (
    <>
      {facts.pos && goal && <Polyline positions={[toLatLng(facts.pos.x, facts.pos.z), toLatLng(goal.x, goal.z)]} pathOptions={LINE} />}
      {stop && <Marker key={`n:${stop.id}`} position={toLatLng(stop.x, stop.z)} icon={NEXT} interactive={false} keyboard={false} zIndexOffset={-400} />}
      {exit && <Marker key={`e:${exit.id}`} position={toLatLng(exit.x, exit.z)} icon={EXIT} interactive={false} keyboard={false} zIndexOffset={-400} />}
    </>
  );
}
