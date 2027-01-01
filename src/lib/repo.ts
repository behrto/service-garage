/**
 * Einziger Schreibzugriff auf die Daten. Ein späteres Backend (z. B. Supabase)
 * kann hier angebunden werden, ohne die Oberfläche zu ändern.
 */
import { db, type TableName, type Tables } from './db'
import type { Base, Modification, RecurringTask, TireChange, Vehicle, WheelSet } from '../types'
import { addKm } from './calc/mileage'
import { isPlanned, safeLink, syncModTasks, taskIds } from './calc/modifications'
import { changeProblem, mountedByChanges, sortChanges } from './calc/tires'
import { today } from './format'

export type Draft<T> = Omit<T, keyof Base> & { id?: string }

const now = () => new Date().toISOString()

/** Schreibt einen neuen Stand in den Verlauf und behält dabei auch den bisherigen. */
function logKm(old: Vehicle | undefined, km: number | undefined, date = today()) {
  let log = old?.kmLog ?? []
  if (!log.length && old?.currentKm !== undefined && old.kmDate) log = [{ date: old.kmDate, km: old.currentKm }]
  return km === undefined || km === old?.currentKm ? log : addKm(log, { date, km })
}

const living = async <K extends 'tireChanges' | 'wheelSets'>(t: K) => ((await db.table(t).toArray()) as Tables[K][]).filter((r) => !r.deletedAt)

/** Hält „montiert“ passend zum letzten Wechsel. Unberührte alte Angaben bleiben stehen. */
async function syncMounted(before: TireChange[], changedId: string) {
  const [after, sets] = [await living('tireChanges'), await living('wheelSets')]
  const next = mountedByChanges(after, sets)
  if (!after.length || (next === mountedByChanges(before, sets) && sortChanges(after).at(-1)?.id !== changedId)) return
  await db.wheelSets.filter((w) => Boolean(w.mounted) !== (w.id === next)).modify({ mounted: false, updatedAt: now() })
  if (next) await db.wheelSets.update(next, { mounted: true })
}

async function checkRetired(set: WheelSet, old?: WheelSet) {
  if (!set.soldDate || (set.soldDate === old?.soldDate && set.soldKm === old?.soldKm)) return
  const last = sortChanges((await living('tireChanges')).filter((c) => c.wheelSetId === set.id)).at(-1)
  if (last && set.soldDate < last.date) throw new Error('Das Datum liegt vor dem letzten Wechsel dieses Radsatzes.')
  if (last?.km !== undefined && set.soldKm !== undefined && set.soldKm < last.km) throw new Error('Der Kilometerstand liegt unter dem letzten Wechsel dieses Radsatzes.')
}

/** Legt die Aufgaben eines Umbaus an, passt sie an oder entfernt sie. `mod` fehlt beim Löschen. */
async function syncTasks(id: string, mod?: Modification) {
  const existing = (await db.tasks.bulkGet(taskIds(id))).filter((t): t is RecurringTask => Boolean(t))
  await db.tasks.bulkPut(syncModTasks(id, mod, existing, today(), now()))
}

function checkModification(m: Modification) {
  if (m.link && !safeLink(m.link)) throw new Error('Der Produktlink muss mit http:// oder https:// beginnen.')
  if (m.status === 'Retourniert' && m.refund === undefined) throw new Error('Bitte die Erstattung eintragen.')
}

export async function save<K extends TableName>(table: K, draft: Draft<Tables[K]>): Promise<string> {
  if (table === 'expenses') {
    const { date, endDate, interval } = draft as Partial<Tables['expenses']>
    if (interval && date && endDate && endDate < date) throw new Error('Das Enddatum liegt vor der ersten Fälligkeit.')
  }
  if (table === 'modifications') checkModification(draft as unknown as Modification)
  const id = draft.id ?? crypto.randomUUID()
  await db.transaction('rw', [...new Set([db.table(table), db.vehicle, db.tireChanges, db.wheelSets, db.tasks])], async () => {
    const old = (await db.table(table).get(id)) as Base | undefined
    const record = { ...draft, id, createdAt: old?.createdAt ?? now(), updatedAt: now() }
    const changes = table === 'tireChanges' ? await living('tireChanges') : []
    if (table === 'tireChanges') {
      const problem = changeProblem(record as unknown as TireChange, changes, await living('wheelSets'))
      if (problem) throw new Error(problem)
    }
    if (table === 'wheelSets') await checkRetired(record as unknown as WheelSet, old as WheelSet | undefined)
    if (table === 'vehicle') {
      const { currentKm, kmDate } = draft as Partial<Vehicle>
      Object.assign(record, { kmLog: logKm(old as Vehicle | undefined, currentKm, kmDate) })
    }
    if (table === 'modifications') {
      const mod = record as unknown as Modification
      mod.linkedIds ??= []
    }
    await db.table(table).put(record)
    if (table === 'modifications') await syncTasks(id, record as unknown as Modification)
    if (table === 'tireChanges') await syncMounted(changes, id)
    // Ein höherer Kilometerstand in einem neuen Eintrag aktualisiert das Fahrzeug.
    // Bei Umbauten zählt nur ein tatsächlicher Einbau mit Datum.
    const mod = table === 'modifications' ? (draft as unknown as Modification) : undefined
    const { km, date } = mod
      ? { km: mod.installDate && !isPlanned(mod) ? mod.km : undefined, date: mod.installDate }
      : (draft as { km?: number; date?: string })
    if (table !== 'vehicle' && km !== undefined) {
      const v = await db.vehicle.get('vehicle')
      if (v && km > (v.currentKm ?? 0)) await db.vehicle.update('vehicle', { currentKm: km, kmDate: date, kmLog: logKm(v, km, date), updatedAt: now() })
    }
  })
  return id
}

/** Markiert als gelöscht (für spätere Synchronisierung); Anhänge werden wirklich entfernt. */
export async function remove(table: TableName, id: string) {
  await db.transaction('rw', [...new Set([db.table(table), db.attachments, db.tireChanges, db.wheelSets, db.tasks])], async () => {
    const changes = table === 'tireChanges' ? await living('tireChanges') : []
    if (table === 'attachments') return db.attachments.delete(id)
    await db.table(table).update(id, { deletedAt: now(), updatedAt: now() })
    if (table === 'tireChanges') await syncMounted(changes, id)
    if (table === 'maintenance' || table === 'modifications') await db.attachments.where('entryId').equals(id).delete()
    if (table === 'modifications') await syncTasks(id)
  })
}

export const patchSettings = (patch: Partial<Tables['settings']>) => db.settings.update('settings', { ...patch, updatedAt: now() })
