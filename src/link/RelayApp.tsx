// The game PC with an extra screen linked: the whole app it runs. The game's
// position, raid and screenshots are read in Rust and go straight to the
// linked screen (src-tauri/src/link.rs); this only keeps what still has to be
// here — the party (this PC may be in it: it then sends the player's
// position), the group's database (src/net/cloud.ts) and the update button.
// No map, layers, route, planner or prices run next to the game.
import { useEffect, useRef } from 'react';
import TitleBar from '../shell/TitleBar';
import RelayScreen from './RelayScreen';
import { useLink } from './useLink';
import { useSquad } from '../squad/useSquad';
import { useAppUpdate } from '../app/useAppUpdate';
import { useCloud } from '../net/cloud';
import { parseLogTime, scanRaidSides, subscribePlayerPosition, subscribeRaidEnded, subscribeRaidStarted } from '../services/tauriEvents';
import { mapIdFromLogLocation } from '../map/logLocationMap';
import { setWebviewMemoryLow } from '../app/webviewMemory';
import { MINIMAP_LABEL } from '../minimap/protocol';
import { phoneStop } from '../phone/phoneApi';

const noop = () => undefined;

/**
 * The map views this PC fed itself would freeze in relay mode (nothing here
 * updates them any more): the minimap overlay closes and the phone map stops.
 * The screen PC has its own; this PC's relay page says so.
 */
async function closeOwnMapViews() {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
  try {
    const { WebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const overlay = await WebviewWindow.getByLabel(MINIMAP_LABEL);
    await overlay?.close();
  } catch {
    /* no overlay open */
  }
  await phoneStop().catch(() => undefined);
}

async function hideMainWindow() {
  if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().hide().catch(() => undefined);
  // Nothing to draw here: WebView2 keeps as little memory as it can.
  setWebviewMemoryLow(true);
}

export default function RelayApp({ onShowHere }: { onShowHere: () => void }) {
  const link = useLink();
  const squad = useSquad();
  const update = useAppUpdate(noop);
  const screens = (link.host?.connected ?? []).map((d) => d.name);

  // To the tray: the panel is on the other PC; its own map views close.
  useEffect(() => {
    void hideMainWindow();
    void closeOwnMapViews();
  }, []);

  // In the party, this PC sends the player's position (the screen does not).
  const squadRef = useRef(squad);
  useEffect(() => {
    squadRef.current = squad;
  }, [squad]);
  useEffect(() => {
    let mapId: string | null = null;
    const offs: (() => void)[] = [];
    let alive = true;
    void (async () => {
      // Linked (or relinked) in the middle of a raid: its start was before
      // this screen mounted, so take the map from the logs (the latest start
      // with no end after it, under 3 h old), or the party gets no position.
      void scanRaidSides()
        .then((scan) => {
          if (!alive || mapId) return;
          const starts = scan.raids
            .map((r) => ({ location: r.location, at: parseLogTime(r.logTime) }))
            .filter((r): r is { location: string | null; at: number } => r.at !== null)
            .sort((x, y) => y.at - x.at);
          const last = starts[0];
          const ended = last && scan.ends.some((e) => (parseLogTime(e.logTime) ?? 0) >= last.at);
          if (last?.location && !ended && Date.now() - last.at < 3 * 60 * 60 * 1000) {
            mapId = mapIdFromLogLocation(last.location) ?? null;
          }
        })
        .catch(() => undefined);
      const a = await subscribeRaidStarted((ev) => {
        mapId = ev.location ? (mapIdFromLogLocation(ev.location) ?? null) : null;
      });
      const ended = await subscribeRaidEnded(() => {
        mapId = null;
      });
      const b = await subscribePlayerPosition((ev) => {
        const s = squadRef.current;
        if (s.inSquad && mapId) s.broadcastPosition({ mapId, x: ev.x, y: ev.y, z: ev.z, rotation: ev.rotation });
      });
      if (alive) offs.push(a, b, ended);
      else {
        a();
        b();
        ended();
      }
    })();
    return () => {
      alive = false;
      offs.forEach((u) => u());
    };
  }, []);
  // The screen shares the quests; this PC still tells the party its name and
  // addresses (they go out with a quest list).
  const { inSquad, broadcastQuests } = squad;
  useEffect(() => {
    if (inSquad) broadcastQuests([]);
  }, [inSquad, broadcastQuests]);

  useCloud(
    { playerName: squad.identity.name, pcName: link.host?.name ?? null, role: 'game', appVersion: update.appVersion },
    noop,
    update.recheck,
    'Tarkov MoA',
  );

  return (
    <div className="app-container">
      <TitleBar update={update.label ? { label: update.label, updating: update.updating, onUpdate: () => void update.apply() } : null} />
      <RelayScreen screens={screens} onShowHere={onShowHere} onUnlink={() => void link.disconnect()} />
    </div>
  );
}
