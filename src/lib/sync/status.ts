/** Kleiner Teil des Abgleichs, der immer geladen ist: Zustand und Start. */
import { db } from '../db'

/** Offene Formulare halten diese Sperre; dann wird nichts unter ihnen verändert. */
export const EDITING_LOCK = 'service-garage-editing'

export type Phase = 'idle' | 'syncing' | 'waiting' | 'offline' | 'auth' | 'full' | 'update' | 'error' | 'decision'
export interface Status { phase: Phase; message: string }

let status: Status = { phase: 'idle', message: '' }
const listeners = new Set<() => void>()
export const syncStatus = () => status
export function subscribeSync(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function publish(phase: Phase, message = '') {
  status = { phase, message }
  listeners.forEach((fn) => fn())
}

/** Was außerhalb der Einstellungen Aufmerksamkeit braucht; in `useLiveQuery` verwenden. */
export async function loadNotice() {
  const meta = await db.syncMeta.get('sync')
  return { conflicts: await db.syncConflicts.count(), connected: Boolean(meta?.provider), decision: meta?.decision }
}

/** Dokumente, deren Inhalt noch geladen wird. */
export const loadAwaiting = async () => (await db.syncMeta.get('sync'))?.awaiting ?? []

/** Lädt den Abgleich nur, wenn eine Cloud verbunden ist. */
export async function initSync() {
  const meta = await db.syncMeta.get('sync')
  if (meta?.provider) (await import('./service')).start()
}
