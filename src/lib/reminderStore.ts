/** Alles, was nur dieses Gerät betrifft: liegt in `localStorage`, nie im Backup oder Abgleich. */
import type { Quiet, Shown } from './calc/reminders'

export interface DeviceState {
  /** Zustimmung zu Systemhinweisen auf diesem Gerät. */
  consent?: boolean
  /** Fahrzeug und Titel im Hinweis nennen; Standard ist neutral. */
  detailed?: boolean
  quiet: Quiet
  /** Ausgeblendet, bis sich die Frist ändert. */
  hidden: Record<string, string>
  shown: Shown
}

export const DEVICE_KEY = 'service-garage-reminders'
const empty = (): DeviceState => ({ quiet: { from: '22:00', to: '07:00' }, hidden: {}, shown: {} })

let cache: { raw: string | null; state: DeviceState } | undefined

export function deviceState(): DeviceState {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(DEVICE_KEY)
  } catch {
    // Gesperrter Speicher: Es gelten die Standardwerte.
  }
  if (cache && cache.raw === raw) return cache.state
  let stored: Partial<DeviceState> = {}
  try {
    stored = JSON.parse(raw ?? '{}') ?? {}
  } catch {
    // Unlesbar: neu beginnen.
  }
  cache = { raw, state: { ...empty(), ...stored } }
  return cache.state
}

const listeners = new Set<() => void>()
export function subscribeDevice(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export function patchDevice(change: (state: DeviceState) => Partial<DeviceState>) {
  const old = deviceState()
  localStorage.setItem(DEVICE_KEY, JSON.stringify({ ...old, ...change(old) }))
  listeners.forEach((fn) => fn())
}

export const clearDevice = () => localStorage.removeItem(DEVICE_KEY)
