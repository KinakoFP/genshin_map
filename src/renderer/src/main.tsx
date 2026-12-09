import React from 'react'
import ReactDOM from 'react-dom/client'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import './styles/theme.css'
import './styles/index.css'
import App from './App'
import { installTauriApi } from './lib/tauriApi'

installTauriApi()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
