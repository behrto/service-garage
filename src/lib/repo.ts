/**
 * Einziger Schreibzugriff auf die Daten. Ein späteres Backend (z. B. Supabase)
 * kann hier angebunden werden, ohne die Oberfläche zu ändern.
 */
import { liveQuery } from 'dexie'
import { convertAttachment, db, type TableName, type Tables } from './db'
import type { Attachment, Base, DocMeta, FileLink, LinkTable, Modification, RecurringTask, TireChange, Vehicle, WheelSet } from '../types'
import { linkIdsOf } from './calc/attachments'
import { DOC_META_KEYS } from './calc/documents'
import { detectType, dataUrlBytes, mimeOf } from './files'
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
  if (table === 'attachments') throw new Error('Dokumente werden über die Dokumentfunktionen gespeichert.')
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

export type NewDocument = DocMeta & Pick<Attachment, 'name' | 'mime' | 'size' | 'kind' | 'stage'> & { dataUrl: string; links?: FileLink[] }

/** Metadaten und Inhalt entstehen gemeinsam oder gar nicht. */
export async function createDocument({ dataUrl, links = [], ...meta }: NewDocument): Promise<string> {
  const id = crypto.randomUUID()
  await db.transaction('rw', db.attachments, db.files, async () => {
    await db.files.add({ id, dataUrl })
    await db.attachments.add({ ...meta, id, links, linkIds: linkIdsOf(links), createdAt: now(), updatedAt: now() })
  })
  return id
}

async function changeDocument(id: string, change: (a: Attachment) => void) {
  await db.transaction('rw', db.attachments, async () => {
    const doc = await db.attachments.get(id)
    if (!doc) throw new Error('Das Dokument ist nicht mehr vorhanden.')
    change(doc)
    await db.attachments.put({ ...doc, linkIds: linkIdsOf(doc.links), updatedAt: now() })
  })
}

/** Übernimmt nur Metadaten. Ein leeres Feld entfernt die Angabe, nicht genannte bleiben. */
export const updateDocument = (id: string, patch: DocMeta & Pick<Attachment, 'stage'>) =>
  changeDocument(id, (doc) => {
    const target = doc as unknown as Record<string, unknown>
    for (const key of [...DOC_META_KEYS, 'stage'] as const) {
      if (!(key in patch)) continue
      const value = (patch as Record<string, unknown>)[key]
      if (value === undefined || value === '') delete target[key]
      else target[key] = value
    }
  })

const same = (a: FileLink, b: FileLink) => a.table === b.table && a.id === b.id

export const linkDocument = (id: string, link: FileLink) =>
  changeDocument(id, (doc) => { if (!doc.links.some((l) => same(l, link))) doc.links = [...doc.links, link] })

export const unlinkDocument = (id: string, link: FileLink) =>
  changeDocument(id, (doc) => { doc.links = doc.links.filter((l) => !same(l, link)) })

/** Endgültig: Metadaten und Inhalt werden entfernt. */
export const deleteDocument = (id: string) =>
  db.transaction('rw', db.attachments, db.files, async () => {
    await db.attachments.delete(id)
    await db.files.delete(id)
  })

/** Legt zu einem Inhalt ohne Metadaten wieder ein Dokument an. */
export async function recoverFile(id: string) {
  await db.transaction('rw', db.attachments, db.files, async () => {
    const file = await db.files.get(id)
    if (!file || (await db.attachments.get(id))) return
    const bytes = dataUrlBytes(file.dataUrl)
    const type = detectType(bytes)
    await db.attachments.add({
      id, links: [], linkIds: [], name: `Wiederhergestellt-${id.slice(0, 8)}.${type === 'jpeg' ? 'jpg' : type ?? 'bin'}`,
      mime: type ? mimeOf(type) : 'application/octet-stream', size: bytes.length, createdAt: now(), updatedAt: now(),
    })
  })
}

/**
 * Markiert als gelöscht (für spätere Synchronisierung). Dateien bleiben immer erhalten,
 * nur ihre Verknüpfung zu diesem Datensatz wird entfernt.
 */
export async function remove(table: Exclude<TableName, 'attachments'>, id: string) {
  await db.transaction('rw', [...new Set([db.table(table), db.attachments, db.tireChanges, db.wheelSets, db.tasks])], async () => {
    const changes = table === 'tireChanges' ? await living('tireChanges') : []
    await db.table(table).update(id, { deletedAt: now(), updatedAt: now() })
    await db.attachments.where('linkIds').equals(id).modify((doc) => {
      doc.links = doc.links.filter((l) => !same(l, { table: table as LinkTable, id }))
      doc.linkIds = linkIdsOf(doc.links)
      doc.updatedAt = now()
    })
    if (table === 'tireChanges') await syncMounted(changes, id)
    if (table === 'modifications') await syncTasks(id)
  })
}

/**
 * Ein noch offener Tab mit einem älteren Stand der App kann nach der Umstellung weiter im alten
 * Format schreiben. Solche Anhänge werden beim Start und bei jeder Änderung nachgezogen.
 */
export async function repairAttachments() {
  const outdated = () => db.attachments.filter((a) => !a.linkIds || !a.links || 'dataUrl' in a).primaryKeys()
  const repair = async (ids: string[]) => {
    for (const id of ids) {
      await db.transaction('rw', [db.attachments, db.files, db.maintenance, db.modifications], () => convertAttachment((name) => db.table(name), id))
    }
  }
  await repair(await outdated())
  liveQuery(outdated).subscribe({ next: (ids) => void repair(ids).catch(console.error), error: console.error })
}

export const patchSettings = (patch: Partial<Tables['settings']>) => db.settings.update('settings', { ...patch, updatedAt: now() })
