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
import { subscribePlayerPosition, subscribeRaidStarted } from '../services/tauriEvents';
import { mapIdFromLogLocation } from '../map/logLocationMap';
import { setWebviewMemoryLow } from '../app/webviewMemory';

const noop = () => undefined;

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

  // To the tray: the panel is on the other PC.
  useEffect(() => {
    void hideMainWindow();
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
      const a = await subscribeRaidStarted((ev) => {
        mapId = ev.location ? (mapIdFromLogLocation(ev.location) ?? null) : null;
      });
      const b = await subscribePlayerPosition((ev) => {
        const s = squadRef.current;
        if (s.inSquad && mapId) s.broadcastPosition({ mapId, x: ev.x, y: ev.y, z: ev.z, rotation: ev.rotation });
      });
      if (alive) offs.push(a, b);
      else {
        a();
        b();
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
      <RelayScreen screens={screens} onShowHere={onShowHere} onUnlink={() => void link.setAllowLinks(false)} />
    </div>
  );
}
