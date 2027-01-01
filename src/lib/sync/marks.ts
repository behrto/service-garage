/** Vermerke, die auch ohne eingerichteten Abgleich beim Schreiben nötig sind. */
import { db } from '../db'

export const syncMarkTables = () => [db.syncMeta, db.syncRecords, db.syncConflicts]

/** Von der App selbst endgültig gelöscht. Muss in der Transaktion des Löschens laufen. */
export async function markGone(table: string, ids: string[]) {
  const rows = await db.syncRecords.bulkGet(ids.map((id) => `${table}/${id}`))
  const known = rows.flatMap((r) => (r ? [{ ...r, gone: true }] : []))
  if (known.length) await db.syncRecords.bulkPut(known)
}

/**
 * Nach dem Einspielen eines Backups darf der alte Stand nie als neuere Änderung gelten.
 * Mit Cloud entscheidet der Nutzer; ohne Cloud beginnt das Gerät mit neuer Kennung von vorn,
 * dann führt ein späterer Abgleich zusammen statt zu überschreiben.
 */
export async function markRestored() {
  const meta = await db.syncMeta.get('sync')
  if (!meta) return
  if (meta.provider) return void (await db.syncMeta.put({ ...meta, decision: 'restore', epoch: meta.epoch + 1 }))
  await db.syncRecords.clear()
  await db.syncConflicts.clear()
  await db.syncMeta.put({ ...meta, deviceId: crypto.randomUUID(), epoch: meta.epoch + 1, decision: undefined })
}
