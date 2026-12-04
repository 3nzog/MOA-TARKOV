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
// The thermal look, after every component's own stylesheet (imported above through App).
import './ui/thermal.css';

/**
 * While another window (the game) has the focus, this one holds still: the
 * animations pause (ui/thermal.css), so it draws nothing it does not need to.
 */
function useStillWhenUnfocused() {
  useEffect(() => {
    const root = document.documentElement;
    const set = () => root.classList.toggle('app-unfocused', !document.hasFocus() || document.hidden);
    set();
    window.addEventListener('focus', set);
    window.addEventListener('blur', set);
    document.addEventListener('visibilitychange', set);
    return () => {
      window.removeEventListener('focus', set);
      window.removeEventListener('blur', set);
      document.removeEventListener('visibilitychange', set);
      root.classList.remove('app-unfocused');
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
