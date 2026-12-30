/**
 * Einziger Schreibzugriff auf die Daten. Ein späteres Backend (z. B. Supabase)
 * kann hier angebunden werden, ohne die Oberfläche zu ändern.
 */
import { db, type TableName, type Tables } from './db'
import type { Base } from '../types'

export type Draft<T> = Omit<T, keyof Base> & { id?: string }

const now = () => new Date().toISOString()

export async function save<K extends TableName>(table: K, draft: Draft<Tables[K]>): Promise<string> {
  const id = draft.id ?? crypto.randomUUID()
  await db.transaction('rw', db.table(table), db.vehicle, async () => {
    const old = (await db.table(table).get(id)) as Base | undefined
    await db.table(table).put({ ...draft, id, createdAt: old?.createdAt ?? now(), updatedAt: now() })
    // Ein höherer Kilometerstand in einem neuen Eintrag aktualisiert das Fahrzeug.
    const { km, date } = draft as { km?: number; date?: string }
    if (table !== 'vehicle' && km !== undefined) {
      const v = await db.vehicle.get('vehicle')
      if (v && km > (v.currentKm ?? 0)) await db.vehicle.update('vehicle', { currentKm: km, kmDate: date, updatedAt: now() })
    }
  })
  return id
}

/** Markiert als gelöscht (für spätere Synchronisierung); Anhänge werden wirklich entfernt. */
export async function remove(table: TableName, id: string) {
  await db.transaction('rw', db.table(table), db.attachments, async () => {
    if (table === 'attachments') return db.attachments.delete(id)
    await db.table(table).update(id, { deletedAt: now(), updatedAt: now() })
    if (table === 'maintenance') await db.attachments.where('entryId').equals(id).delete()
  })
}

export const patchSettings = (patch: Partial<Tables['settings']>) => db.settings.update('settings', { ...patch, updatedAt: now() })

export async function mountWheelSet(id: string) {
  await db.wheelSets.toCollection().modify((w) => {
    w.mounted = w.id === id
    w.updatedAt = now()
  })
}
