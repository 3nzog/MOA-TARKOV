import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Inter with its optical-size axis: 20px and up draw with Inter Display forms.
import '@fontsource-variable/inter/opsz.css'
import '@fontsource-variable/jetbrains-mono/index.css'
// The stencil is the wordmark only (opening, onboarding welcome).
import '@fontsource/big-shoulders-stencil-display/800'
import './ui/tokens.css'
import './index.css'
// Loop caps and the cheap pause while the game has the focus (every window).
import './ui/perf.css'
import './squad/squad.css'
import { setupI18n } from './i18n'
import Root from './Root'
import { initAppearance } from './appearance/useAppearance'
import { installExternalLinks } from './services/openExternal'

// Theme, accent and glass come from the saved appearance before anything paints.
initAppearance()

// Links to the wiki, tarkov.dev and the like open in the player's browser.
installExternalLinks()

// The same bundle serves the minimap overlay window (opened by the main window
// with ?view=minimap). It renders only the minimap — no squad connection, no
// watchers of its own; the main window feeds it over Tauri events.
// A phone on the home Wi-Fi (QR code, ?view=phone) gets the map only, fed by the PC over a socket.
const view = new URLSearchParams(window.location.search).get('view')

const mount = () => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <Root view={view} />
    </StrictMode>,
  )
}

if (view === 'minimap') {
  // The minimap overlay gets its few texts already translated from the main
  // window (minimap/protocol.ts) and nothing in it uses i18next: it mounts at
  // once, with no language to look up, load and init every time it opens.
  mount()
} else {
  // Resolve the language (user choice → EFT game language → system → English)
  // and init i18next before first render so the UI never flashes the wrong locale.
  void setupI18n().finally(mount)
}
