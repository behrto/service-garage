/** Installation als Web-App. Android bietet dafür ein Ereignis, auf iOS geht es nur von Hand. */
interface InstallPrompt extends Event {
  prompt(): Promise<unknown>
}

let prompt: InstallPrompt | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((fn) => fn())

export const installPrompt = () => prompt
export function subscribeInstall(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Früh aufrufen: Das Ereignis kommt kurz nach dem Start. */
export function watchInstall() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    prompt = event as InstallPrompt
    emit()
  })
  window.addEventListener('appinstalled', () => {
    prompt = undefined
    emit()
  })
}

export async function install() {
  const event = prompt
  prompt = undefined
  emit()
  await event?.prompt()
}

export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
