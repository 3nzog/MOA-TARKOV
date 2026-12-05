// The main window: the app with its squad and link connections. Its own chunk,
// so the minimap overlay and the phone page do not load it.
import { useEffect, useState } from 'react';
import { useLink } from './link/useLink';
import RelayApp from './link/RelayApp';
import App from './App.tsx';
import { SquadProvider } from './squad/SquadContext';
import { LinkProvider } from './link/LinkProvider';
import { PairingProvider } from './link/PairingProvider';
import { useWebviewMemory } from './app/webviewMemory';
import ErrorBoundary from './app/ErrorBoundary';
import CloseAsk from './shell/CloseAsk';
import LinkRequestDialog from './link/LinkRequestDialog';
import PairDialog from './link/PairDialog';

/**
 * While another window (the game) has the focus, this one holds still: the
 * loops that are running pause through the Web Animations API (no style
 * recalc), loops that start meanwhile wait (one narrow rule in ui/perf.css),
 * and one-shot entrances and transitions finish normally — so a page opened by
 * an in-game screenshot is visible at once. Never a universal selector under
 * html.app-unfocused: it restyled the whole document on every alt-tab (7-86 ms).
 */
function useStillWhenUnfocused() {
  useEffect(() => {
    const root = document.documentElement;
    const held: Animation[] = [];
    const isLoop = (a: Animation) => {
      const n = a.effect?.getTiming().iterations ?? 1;
      return n === Infinity || n > 1;
    };
    const resume = () => {
      for (const a of held.splice(0)) if (a.playState === 'paused') a.play();
    };
    const sync = () => {
      const away = document.hidden || !document.hasFocus();
      if (away === root.classList.contains('app-unfocused')) return; // focus + blur both fire: act once
      root.classList.toggle('app-unfocused', away); // narrow invalidation only (perf.css)
      if (!away) return resume();
      if (typeof document.getAnimations !== 'function') return; // jsdom
      for (const a of document.getAnimations()) {
        if (a.playState === 'running' && isLoop(a)) {
          a.pause();
          held.push(a);
        }
      }
    };
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('blur', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('blur', sync);
      document.removeEventListener('visibilitychange', sync);
      root.classList.remove('app-unfocused');
      resume();
    };
  }, []);
}

/**
 * The game PC with an extra screen linked runs only the relay (RelayApp): the
 * panel is on the other PC. Anything else runs the whole app.
 */
function Main() {
  const link = useLink();
  const [panelHere, setPanelHere] = useState(false);
  const relay = link.role === 'game' && (link.host?.connected.length ?? 0) > 0 && !panelHere;
  return relay ? <RelayApp onShowHere={() => setPanelHere(true)} /> : <App />;
}

function MainShell() {
  useStillWhenUnfocused();
  useWebviewMemory();
  return (
    <LinkProvider>
      <SquadProvider>
        <PairingProvider>
          <Main />
          {/* Here, not in App: the game PC in relay mode answers them too. */}
          <LinkRequestDialog />
          <PairDialog />
          <CloseAsk />
        </PairingProvider>
      </SquadProvider>
    </LinkProvider>
  );
}

/** An error anywhere below shows a message with a reload, not a white window. */
export default function MainWindow() {
  return (
    <ErrorBoundary>
      <MainShell />
    </ErrorBoundary>
  );
}
