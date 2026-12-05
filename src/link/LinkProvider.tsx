// Keeps the link between this PC and the player's other PC going, on its own:
//  - "auto" (default): the PC with the game (its logs) is the game PC and
//    accepts links; a PC without the game looks for the game PC on the
//    network every few seconds and links as soon as it shows up.
//  - On the same home network the game PC accepts without asking (Radmin
//    still asks once); a known PC relinks by itself, even if its IP changed.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  hasGameLogs,
  linkAnswer,
  linkAvailable,
  linkConnect,
  linkDisconnect,
  linkFind,
  linkForget,
  linkHostStart,
  linkHostStatus,
  linkHostStop,
  linkSetAutoAccept,
  loadPrefs,
  onLinkChanged,
  onLinkClient,
  onLinkRequest,
  onLinkRequestDone,
  pickAutoTarget,
  savePrefs,
  setLinkedViewer,
  type FoundLink,
  type LinkClientStatus,
  type LinkHostStatus,
  type LinkMode,
  type LinkPrefs,
  type LinkRequest,
} from './linkApi';
import { LinkCtx, type LinkApi } from './useLink';
import { netLog } from '../net/netApi';
import i18n from 'i18next';

const SEARCH_EVERY_MS = 8000;

const inTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** A PC asks to link: the window comes up and Windows shows a notification. */
async function showForRequest(name: string) {
  if (!inTauri()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('main_show');
  } catch {
    /* the dialog still waits in the window */
  }
  try {
    const n = await import('@tauri-apps/plugin-notification');
    let ok = await n.isPermissionGranted();
    if (!ok) ok = (await n.requestPermission()) === 'granted';
    if (ok) n.sendNotification({ title: 'Tarkov MoA', body: i18n.t('link.request.notify', { name }) });
  } catch {
    /* no notifications here */
  }
}
/** Lost this long: look for the game PC again (its IP may have changed). */
const REFIND_AFTER_MS = 20000;

export function LinkProvider({ children }: { children: ReactNode }) {
  const available = linkAvailable();
  const [prefs, setPrefs] = useState<LinkPrefs>(() => loadPrefs());
  const [host, setHost] = useState<LinkHostStatus | null>(null);
  const [client, setClient] = useState<LinkClientStatus | null>(null);
  const [requests, setRequests] = useState<LinkRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [hasGame, setHasGame] = useState<boolean | null>(null);
  // "Desanexar" pauses linking for this session only: the mode and the saved
  // game PC stay (saving "off" left PCs unlinked for good, never knowing why).
  const [paused, setPaused] = useState(false);
  const prefsRef = useRef(prefs);
  const clientRef = useRef(client);
  const lostSince = useRef<number | null>(null);

  const update = useCallback((next: LinkPrefs) => {
    prefsRef.current = next;
    setPrefs(next);
    savePrefs(next);
  }, []);

  // Which PC is this? The one with the game's logs is the game PC.
  useEffect(() => {
    if (!available) return;
    let alive = true;
    void hasGameLogs().then((g) => alive && setHasGame(g));
    return () => {
      alive = false;
    };
  }, [available]);

  // A PC with the game, set to "screen" and never linked to anything: a role
  // left by an old pairing on a one-PC setup (game and panel together). Back
  // to "auto", where the game's logs make it the game PC and nothing nags.
  useEffect(() => {
    if (hasGame === true && prefs.mode === 'screen' && !prefs.target && !paused) {
      netLog('anexar: este PC tem o jogo e nunca se anexou: modo automático');
      update({ ...prefsRef.current, mode: 'auto' });
    }
  }, [hasGame, prefs.mode, prefs.target, paused, update]);

  const role: 'game' | 'screen' | 'off' | null =
    paused || prefs.mode === 'off'
      ? 'off'
      : prefs.mode === 'game' || prefs.mode === 'screen'
        ? prefs.mode
        : hasGame === null
          ? null
          : hasGame
            ? 'game'
            : 'screen';

  // Events from the Rust side.
  useEffect(() => {
    if (!available) return;
    const unlistens: (() => void)[] = [];
    let alive = true;
    void (async () => {
      const subs = await Promise.all([
        onLinkRequest((r) => {
          setRequests((list) => (list.some((x) => x.id === r.id) ? list : [...list, r]));
          // The window may be hidden in the tray (or in relay mode): bring it
          // up, and say so in Windows too, or the request times out unseen.
          void showForRequest(r.name);
        }),
        onLinkRequestDone((id) => setRequests((list) => list.filter((x) => x.id !== id))),
        onLinkChanged((s) => setHost((cur) => ({ ...s, firewall: cur?.firewall ?? s.firewall }))),
        onLinkClient((s) => {
          clientRef.current = s;
          setClient(s);
          setLinkedViewer(s.state === 'linked');
          if (s.state === 'linked') lostSince.current = null;
          else if (s.state === 'lost' && lostSince.current === null) lostSince.current = Date.now();
          // The game PC said no (or forgot this PC): forget it here too, and
          // never ask it again on its own (only by hand in Settings).
          if (s.state === 'refused') {
            const p = prefsRef.current;
            const name = s.name ?? p.target?.name;
            if (p.target || (name && !p.refused.includes(name))) {
              update({ ...p, target: null, refused: name && !p.refused.includes(name) ? [...p.refused, name].slice(-20) : p.refused });
            }
          }
          if (s.state === 'linked' && s.name && prefsRef.current.target && prefsRef.current.target.name !== s.name) {
            update({ ...prefsRef.current, target: { ...prefsRef.current.target, name: s.name } });
          }
        }),
      ]);
      if (alive) unlistens.push(...subs);
      else subs.forEach((u) => u());
    })();
    return () => {
      alive = false;
      unlistens.forEach((u) => u());
    };
  }, [available, update]);

  // Home-network PCs accepted without asking (setting).
  useEffect(() => {
    if (available) void linkSetAutoAccept(prefs.autoAcceptLan).catch(() => undefined);
  }, [available, prefs.autoAcceptLan]);

  const connectTo = useCallback(
    async (to: FoundLink, manual: boolean) => {
      setError(null);
      try {
        const { code } = await linkConnect(to.host, to.port, manual);
        const p = prefsRef.current;
        update({ ...p, target: to, refused: manual ? p.refused.filter((n) => n !== to.name) : p.refused });
        const s: LinkClientStatus = { state: 'connecting', host: to.host, port: to.port, code };
        clientRef.current = s;
        setClient(s);
      } catch (e) {
        setError(String(e));
      }
    },
    [update],
  );

  // Game PC: accept links. Anything else: stop accepting.
  useEffect(() => {
    if (!available || role === null) return;
    if (role === 'game') {
      linkHostStart()
        .then(setHost)
        .catch((e) => {
          setError(String(e));
          netLog(`não abriu este PC para anexar: ${String(e)}`);
        });
    } else {
      void linkHostStop()
        .catch(() => undefined)
        .then(() => linkHostStatus().then(setHost).catch(() => undefined));
    }
  }, [available, role]);

  // Extra screen: relink to the last game PC at once, then keep looking.
  useEffect(() => {
    if (!available || role !== 'screen') {
      if (available && role !== null && clientRef.current) {
        void linkDisconnect().catch(() => undefined);
        setLinkedViewer(false);
        clientRef.current = null;
        setClient(null);
      }
      return;
    }
    const t0 = prefsRef.current.target;
    if (t0 && !clientRef.current) void connectTo(t0, false);
    let busy = false;
    const tick = async () => {
      if (busy) return;
      const c = clientRef.current;
      const lostLong = c?.state === 'lost' && lostSince.current !== null && Date.now() - lostSince.current > REFIND_AFTER_MS;
      // A game PC on another version is not asked again until one updates.
      const idle = !c || c.state === 'off' || c.state === 'refused';
      if (c?.state === 'version') return;
      if (!idle && !lostLong) return;
      busy = true;
      try {
        const found = await linkFind(1500);
        const pick = pickAutoTarget(found, prefsRef.current);
        if (!pick) return;
        // Lost but the same address still answers: the link retries on its own.
        if (lostLong && c && pick.host === c.host) return;
        netLog(`anexar: achou ${pick.name} (${pick.host}), anexando sozinho`);
        lostSince.current = null;
        await connectTo(pick, false);
      } catch {
        /* nothing found this time */
      } finally {
        busy = false;
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), SEARCH_EVERY_MS);
    return () => window.clearInterval(id);
  }, [available, role, connectTo]);

  // By hand (Settings): asks even a PC that refused before, and ends a pause.
  const connect = useCallback(
    (to: FoundLink) => {
      setPaused(false);
      return connectTo(to, true);
    },
    [connectTo],
  );
  const resume = useCallback(() => setPaused(false), []);

  const setMode = useCallback(
    (mode: LinkMode) => {
      setError(null);
      update({ ...prefsRef.current, mode });
    },
    [update],
  );

  const setAutoAcceptLan = useCallback(
    (on: boolean) => update({ ...prefsRef.current, autoAcceptLan: on }),
    [update],
  );

  // Kept for the settings screen: "allow links" = this is the game PC.
  const setAllowLinks = useCallback(async (on: boolean) => setMode(on ? 'game' : 'off'), [setMode]);

  const find = useCallback(async () => {
    setError(null);
    try {
      return await linkFind(1800);
    } catch (e) {
      setError(String(e));
      return [];
    }
  }, []);

  const disconnect = useCallback(async () => {
    await linkDisconnect().catch(() => undefined);
    setLinkedViewer(false);
    clientRef.current = null;
    setClient(null);
    // Unlinking by hand pauses linking for this session (no search, no
    // hosting); the mode and the game PC are kept for the next start.
    setPaused(true);
  }, []);

  const answer = useCallback(async (id: string, accept: boolean) => {
    setRequests((list) => list.filter((x) => x.id !== id));
    await linkAnswer(id, accept).catch(() => undefined);
  }, []);

  const forget = useCallback(async (device: string) => {
    await linkForget(device).catch(() => undefined);
    setHost(await linkHostStatus().catch(() => null));
  }, []);

  const api = useMemo<LinkApi>(
    () => ({
      available,
      prefs,
      role,
      hasGame,
      host,
      client,
      requests,
      error,
      paused,
      resume,
      setMode,
      setAutoAcceptLan,
      setAllowLinks,
      find,
      connect,
      disconnect,
      answer,
      forget,
    }),
    [available, prefs, role, hasGame, host, client, requests, error, paused, resume, setMode, setAutoAcceptLan, setAllowLinks, find, connect, disconnect, answer, forget],
  );
  return <LinkCtx.Provider value={api}>{children}</LinkCtx.Provider>;
}
