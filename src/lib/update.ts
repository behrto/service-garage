/** Anmeldung des Service Workers und Wechsel auf eine neue Version. Nie ohne Zustimmung. */
import { editingCount } from './editing'
import { EDITING_LOCK } from './sync/status'

/** Aus `vite.config.ts`. */
declare const __SERVICE_WORKER__: boolean

export interface UpdateState {
  /** `reload`: Die neue Version ist schon aktiv, dieser Tab läuft noch mit der alten. */
  phase: 'none' | 'available' | 'applying' | 'reload'
  message: string
}

let state: UpdateState = { phase: 'none', message: '' }
const listeners = new Set<() => void>()
export const updateState = () => state
export function subscribeUpdate(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
function publish(phase: UpdateState['phase'], message = '') {
  state = { phase, message }
  listeners.forEach((fn) => fn())
}

const BUSY = 'Bitte zuerst das offene Formular speichern oder schließen.'
let registration: ServiceWorkerRegistration | undefined
let requested = false
let reloading = false
let checked = 0

function reload() {
  if (reloading) return
  reloading = true
  window.location.reload()
}

/** Wartet, bis eine gerade ladende Version bereit oder verworfen ist. */
const settled = (worker: ServiceWorker | null) => new Promise<void>((resolve) => {
  if (!worker || worker.state !== 'installing') return resolve()
  worker.addEventListener('statechange', () => { if (worker.state !== 'installing') resolve() })
})

/** Eine wartende Version neben einer aktiven ist ein Update, sonst ist es die erste Installation. */
function notice() {
  if (registration?.waiting && registration.active && state.phase === 'none') publish('available')
}

async function search() {
  if (!registration) return
  checked = Date.now()
  await registration.update()
}

export type CheckResult = 'available' | 'current' | 'failed' | 'unsupported'

export async function checkForUpdate(): Promise<CheckResult> {
  if (!registration) return 'unsupported'
  try {
    await search()
    const next = registration.installing
    await settled(next)
    notice()
    return registration.waiting ? 'available' : next?.state === 'redundant' ? 'failed' : 'current'
  } catch {
    return 'failed'
  }
}

/** Wechselt auf die neue Version und lädt genau einmal neu. Ohne neue Version wird nur neu geladen. */
export async function applyUpdate(): Promise<void> {
  if (editingCount()) return publish(state.phase === 'none' ? 'available' : state.phase, BUSY)
  const run = async () => {
    publish('applying')
    // Offline bleibt eine schon geladene Version nutzbar.
    await search().catch(() => {})
    await settled(registration?.installing ?? null)
    const worker = registration?.waiting
    if (!worker) return reload()
    requested = true
    worker.postMessage('SKIP_WAITING')
    // Die Sperre bleibt bis zum Neuladen bestehen.
    await new Promise((resolve) => setTimeout(resolve, 15_000))
    publish('reload')
  }
  if (!navigator.locks) return run()
  await navigator.locks.request(EDITING_LOCK, { ifAvailable: true }, (lock) => (lock ? run() : publish('available', BUSY)))
}

export function registerServiceWorker() {
  if (!import.meta.env.PROD || !__SERVICE_WORKER__ || !('serviceWorker' in navigator)) return
  const container = navigator.serviceWorker
  let controlled = Boolean(container.controller)
  container.addEventListener('controllerchange', () => {
    // Die erste Installation übernimmt die Seite, ohne sie neu zu laden.
    const first = !controlled
    controlled = true
    if (first && !requested) return
    if (editingCount()) publish('reload')
    else reload()
  })
  container.addEventListener('message', (event) => {
    if (event.data === 'OPEN_REMINDERS' && !editingCount()) window.location.hash = '#/erinnerungen'
  })
  container.startMessages()
  container.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).then((result) => {
    registration = result
    const watch = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', notice)
    result.addEventListener('updatefound', () => watch(result.installing))
    watch(result.installing)
    notice()
    search().catch(() => {})
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - checked > 3600_000) search().catch(() => {})
    })
  }).catch((err) => console.warn('Service Worker nicht verfügbar:', err))
}
