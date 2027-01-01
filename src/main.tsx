import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { offerReloadOnLoadError } from './lib/staleApp'
import { applyCachedAccent } from './lib/theme'
import { registerServiceWorker } from './lib/update'
import { watchInstall } from './lib/install'
import './styles/index.css'

// Bittet den Browser, die lokalen Daten nicht automatisch zu löschen.
navigator.storage?.persist?.().catch(() => {})

applyCachedAccent()
offerReloadOnLoadError()
watchInstall()
registerServiceWorker()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
