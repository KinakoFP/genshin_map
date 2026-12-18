import React, { lazy, Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import '@fontsource-variable/geist'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource-variable/alegreya/wght.css'
import '@fontsource-variable/alegreya/wght-italic.css'
import '@fontsource/alegreya-sc/latin-400.css'
import './styles/theme.css'
import './styles/index.css'
import './styles/book.css'
import type { PanelName } from './api'
import { initAppearance } from './lib/appearance'
import { installTauriApi } from './lib/tauriApi'

installTauriApi()
initAppearance()

// A detached panel's window (src-tauri/src/panels.rs) loads that panel only.
const panel = (window as unknown as { __PANEL__?: PanelName }).__PANEL__
const App = lazy(() => import('./App'))
const PanelWindow = lazy(() => import('./PanelWindow'))

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={null}>{panel ? <PanelWindow panel={panel} /> : <App />}</Suspense>
  </React.StrictMode>
)
