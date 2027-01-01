/**
 * Einziger Schreibzugriff auf die Daten. Eine spätere Synchronisierung
 * kann hier angebunden werden, ohne die Oberfläche zu ändern.
 */
import { liveQuery } from 'dexie'
import { convertAttachment, db, OWNED_TABLES, TABLE_NAMES, type TableName, type Tables } from './db'
import type { Attachment, Base, DocMeta, FileLink, LinkTable, Modification, RecurringTask, TireChange, Valuation, Vehicle, WheelSet } from '../types'
import { linkIdsOf } from './calc/attachments'
import { DOC_META_KEYS } from './calc/documents'
import { detectType, dataUrlBytes, mimeOf } from './files'
import { addKm } from './calc/mileage'
import { scenarioProblem, valuationProblem } from './calc/value'
import { isPlanned, safeLink, syncModTasks, taskIds } from './calc/modifications'
import { changeProblem, mountedByChanges, sortChanges } from './calc/tires'
import { today } from './format'
import { adoptRecord, deleteBlocker, FIRST_VEHICLE, isActive, needsAdoption, ownerOf, parentsOf, placeholderVehicle, sortVehicles, startVehicle, taskId, type Loose } from './calc/vehicles'
import { defaultSettings, defaultTasks } from '../data/defaults'
import { setWantedVehicle, shownVehicle, wantedVehicle } from './vehicleState'
import { markGone, syncMarkTables } from './sync/marks'

export type Draft<T> = Omit<T, keyof Base> & { id?: string }

const now = () => new Date().toISOString()

/** Schreibt einen neuen Stand in den Verlauf und behält dabei auch den bisherigen. */
function logKm(old: Vehicle | undefined, km: number | undefined, date = today()) {
  let log = old?.kmLog ?? []
  if (!log.length && old?.currentKm !== undefined && old.kmDate) log = [{ date: old.kmDate, km: old.currentKm }]
  return km === undefined || km === old?.currentKm ? log : addKm(log, { date, km })
}

const isOwned = (table: TableName) => (OWNED_TABLES as TableName[]).includes(table)

/** Alle Abfragen bleiben beim Fahrzeug des Datensatzes. */
const living = async <K extends 'tireChanges' | 'wheelSets'>(t: K, vehicleId: string) =>
  ((await db.table(t).toArray()) as Tables[K][]).filter((r) => !r.deletedAt && ownerOf(r) === vehicleId)

async function requireVehicle(id: string) {
  if (!(await db.vehicle.get(id))) throw new Error('Dieses Fahrzeug wurde inzwischen gelöscht.')
}

/** Fahrzeug eines verknüpften Datensatzes; undefined, wenn es ihn nicht gibt. */
async function linkOwner(link: { table: string; id: string }) {
  if (link.table === 'vehicle') return link.id
  const record = await db.table(link.table).get(link.id)
  return record ? ownerOf(record) : undefined
}

const FOREIGN = 'Verknüpfungen sind nur innerhalb desselben Fahrzeugs möglich.'

async function requireSameVehicle(links: { table: string; id: string }[], vehicleId: string) {
  for (const link of links) if (((await linkOwner(link)) ?? vehicleId) !== vehicleId) throw new Error(FOREIGN)
}

/** Hält „montiert“ passend zum letzten Wechsel. Unberührte alte Angaben bleiben stehen. */
async function syncMounted(before: TireChange[], changedId: string, vehicleId: string) {
  const [after, sets] = [await living('tireChanges', vehicleId), await living('wheelSets', vehicleId)]
  const next = mountedByChanges(after, sets)
  if (!after.length || (next === mountedByChanges(before, sets) && sortChanges(after).at(-1)?.id !== changedId)) return
  await db.wheelSets.filter((w) => ownerOf(w) === vehicleId && Boolean(w.mounted) !== (w.id === next)).modify({ mounted: false, updatedAt: now() })
  if (next) await db.wheelSets.update(next, { mounted: true })
}

async function checkRetired(set: WheelSet, old?: WheelSet) {
  if (!set.soldDate || (set.soldDate === old?.soldDate && set.soldKm === old?.soldKm)) return
  const last = sortChanges((await living('tireChanges', ownerOf(set))).filter((c) => c.wheelSetId === set.id)).at(-1)
  if (last && set.soldDate < last.date) throw new Error('Das Datum liegt vor dem letzten Wechsel dieses Radsatzes.')
  if (last?.km !== undefined && set.soldKm !== undefined && set.soldKm < last.km) throw new Error('Der Kilometerstand liegt unter dem letzten Wechsel dieses Radsatzes.')
}

/** Legt die Aufgaben eines Umbaus an, passt sie an oder entfernt sie. `mod` fehlt beim Löschen. */
async function syncTasks(id: string, vehicleId: string, mod?: Modification) {
  const existing = (await db.tasks.bulkGet(taskIds(id))).filter((t): t is RecurringTask => Boolean(t))
  await db.tasks.bulkPut(syncModTasks(id, mod, existing, today(), now()).map((t) => ({ ...t, vehicleId })))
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
  if (table === 'valuations') {
    const problem = valuationProblem(draft as unknown as Valuation)
    if (problem) throw new Error(problem)
  }
  const id = draft.id ?? crypto.randomUUID()
  // Gleich beim Aufruf festhalten: Ein späterer Wechsel ändert das Ziel nicht.
  const target = shownVehicle()
  await db.transaction('rw', [...new Set([db.table(table), db.vehicle, db.tireChanges, db.wheelSets, db.tasks, db.maintenance, db.expenses])], async () => {
    const old = (await db.table(table).get(id)) as (Base & { vehicleId?: string }) | undefined
    const record = { ...draft, id, createdAt: old?.createdAt ?? now(), updatedAt: now() }
    // Beim Bearbeiten bleibt das Fahrzeug des Datensatzes erhalten.
    const vehicleId = table === 'vehicle' ? id : old ? ownerOf(old) : (draft as { vehicleId?: string }).vehicleId ?? target
    if (table === 'vehicle' && !old && id !== FIRST_VEHICLE) await requireVehicle(id)
    if (isOwned(table)) {
      Object.assign(record, { vehicleId })
      await requireVehicle(vehicleId)
      const { wheelSetId, linkedIds } = draft as { wheelSetId?: string; linkedIds?: string[] }
      await requireSameVehicle([
        ...(wheelSetId ? [{ table: 'wheelSets', id: wheelSetId }] : []),
        ...(linkedIds ?? []).flatMap((x) => [{ table: 'maintenance', id: x }, { table: 'expenses', id: x }]),
      ], vehicleId)
    }
    const changes = table === 'tireChanges' ? await living('tireChanges', vehicleId) : []
    if (table === 'tireChanges') {
      const problem = changeProblem(record as unknown as TireChange, changes, await living('wheelSets', vehicleId))
      if (problem) throw new Error(problem)
    }
    if (table === 'wheelSets') await checkRetired(record as unknown as WheelSet, old as WheelSet | undefined)
    if (table === 'vehicle') {
      const { currentKm, kmDate } = draft as Partial<Vehicle>
      const problem = scenarioProblem(draft as Partial<Vehicle>, old as Vehicle | undefined)
      if (problem) throw new Error(problem)
      Object.assign(record, { kmLog: logKm(old as Vehicle | undefined, currentKm, kmDate) })
    }
    if (table === 'modifications') {
      const mod = record as unknown as Modification
      mod.linkedIds ??= []
    }
    await db.table(table).put(record)
    if (table === 'modifications') await syncTasks(id, vehicleId, record as unknown as Modification)
    if (table === 'tireChanges') await syncMounted(changes, id, vehicleId)
    // Ein höherer Kilometerstand in einem neuen Eintrag aktualisiert das Fahrzeug.
    // Bei Umbauten zählt nur ein tatsächlicher Einbau mit Datum.
    const mod = table === 'modifications' ? (draft as unknown as Modification) : undefined
    const { km, date } = mod
      ? { km: mod.installDate && !isPlanned(mod) ? mod.km : undefined, date: mod.installDate }
      : (draft as { km?: number; date?: string })
    // Eine Bewertung in der Zukunft sagt nichts über den heutigen Stand.
    const future = table === 'valuations' && date !== undefined && date > today()
    if (table !== 'vehicle' && km !== undefined && !future) {
      const v = await db.vehicle.get(vehicleId)
      if (v && km > (v.currentKm ?? 0)) await db.vehicle.update(vehicleId, { currentKm: km, kmDate: date, kmLog: logKm(v, km, date), updatedAt: now() })
    }
  })
  return id
}

export type NewDocument = DocMeta & Pick<Attachment, 'name' | 'mime' | 'size' | 'kind' | 'stage' | 'vehicleId'> & { dataUrl: string; links?: FileLink[] }

/**
 * Metadaten und Inhalt entstehen gemeinsam oder gar nicht. Das Fahrzeug folgt aus der
 * Angabe, sonst aus den Verknüpfungen, sonst aus der Ansicht beim Aufruf.
 */
export async function createDocument({ dataUrl, links = [], vehicleId, ...meta }: NewDocument): Promise<string> {
  const id = crypto.randomUUID()
  const target = shownVehicle()
  await db.transaction('rw', [...TABLE_NAMES.map((t) => db.table(t)), db.files], async () => {
    let owner = vehicleId
    for (const link of links) owner ??= await linkOwner(link)
    owner ??= target
    await requireVehicle(owner)
    await requireSameVehicle(links, owner)
    await db.files.add({ id, dataUrl })
    await db.attachments.add({ ...meta, id, vehicleId: owner, links, linkIds: linkIdsOf(links), createdAt: now(), updatedAt: now() })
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
  db.transaction('rw', TABLE_NAMES.map((t) => db.table(t)), async () => {
    const doc = await db.attachments.get(id)
    if (doc) await requireSameVehicle([link], ownerOf(doc))
    await changeDocument(id, (d) => { if (!d.links.some((l) => same(l, link))) d.links = [...d.links, link] })
  })

export const unlinkDocument = (id: string, link: FileLink) =>
  changeDocument(id, (doc) => { doc.links = doc.links.filter((l) => !same(l, link)) })

/** Endgültig: Metadaten und Inhalt werden entfernt. */
export const deleteDocument = (id: string) =>
  db.transaction('rw', [db.attachments, db.files, db.syncRecords], async () => {
    await markGone('attachments', [id])
    await db.attachments.delete(id)
    await db.files.delete(id)
  })

/** Legt zu einem Inhalt ohne Metadaten wieder ein Dokument an. */
export async function recoverFile(id: string) {
  const vehicleId = shownVehicle()
  await db.transaction('rw', db.attachments, db.files, db.vehicle, async () => {
    await requireVehicle(vehicleId)
    const file = await db.files.get(id)
    if (!file || (await db.attachments.get(id))) return
    const bytes = dataUrlBytes(file.dataUrl)
    const type = detectType(bytes)
    await db.attachments.add({
      id, vehicleId, links: [], linkIds: [], name: `Wiederhergestellt-${id.slice(0, 8)}.${type === 'jpeg' ? 'jpg' : type ?? 'bin'}`,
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
    const record = await db.table(table).get(id)
    const vehicleId = ownerOf(record ?? {})
    const changes = table === 'tireChanges' ? await living('tireChanges', vehicleId) : []
    await db.table(table).update(id, { deletedAt: now(), updatedAt: now() })
    await db.attachments.where('linkIds').equals(id).modify((doc) => {
      doc.links = doc.links.filter((l) => !same(l, { table: table as LinkTable, id }))
      doc.linkIds = linkIdsOf(doc.links)
      doc.updatedAt = now()
    })
    if (table === 'tireChanges') await syncMounted(changes, id, vehicleId)
    if (table === 'modifications') await syncTasks(id, vehicleId)
  })
}

/**
 * Ein noch offener Tab mit einem älteren Stand der App kann nach der Umstellung weiter im alten
 * Format schreiben. Solche Datensätze werden beim Start und bei jeder Änderung nachgezogen:
 * Anhänge ins neue Format, fehlende Fahrzeugzuordnung, und für Einträge ohne vorhandenes
 * Fahrzeug entsteht ein archiviertes Ersatzfahrzeug.
 */
export async function repairData() {
  const oldFiles = () => db.attachments.filter((a) => !a.linkIds || !a.links || 'dataUrl' in a).primaryKeys()
  const outdated = async () => {
    const vehicles = new Set(await db.vehicle.toCollection().primaryKeys())
    const records: { table: TableName; id: string }[] = []
    const lost = new Set<string>()
    for (const table of OWNED_TABLES) {
      await db.table(table).each((r: Loose) => {
        if (needsAdoption(table, r)) records.push({ table, id: r.id })
        const owner = ownerOf(r)
        if (!vehicles.has(owner)) lost.add(owner)
      })
    }
    return { files: await oldFiles(), records, lost: [...lost] }
  }
  type Found = Awaited<ReturnType<typeof outdated>>
  const repair = async ({ files, records, lost }: Found) => {
    for (const id of files) {
      await db.transaction('rw', [db.attachments, db.files, db.maintenance, db.modifications], () => convertAttachment((name) => db.table(name), id))
    }
    if (!records.length && !lost.length) return
    await db.transaction('rw', TABLE_NAMES.map((t) => db.table(t)), async () => {
      for (const { table, id } of records) {
        const record = (await db.table(table).get(id)) as Loose | undefined
        if (!record) continue
        const parents = new Map<string, { vehicleId?: string }>()
        for (const p of parentsOf(table, record)) {
          if (p.table === 'vehicle') continue
          const parent = await db.table(p.table).get(p.id)
          if (parent) parents.set(`${p.table}:${p.id}`, parent)
        }
        adoptRecord(table, record, (t, x) => parents.get(`${t}:${x}`))
        await db.table(table).put(record)
      }
      for (const id of lost) if (!(await db.vehicle.get(id))) await db.vehicle.add(placeholderVehicle(id, now()))
    })
  }
  await repair(await outdated())
  // Nach dem Umstellen kann erst sichtbar werden, dass ein Fahrzeug fehlt.
  await repair(await outdated())
  liveQuery(outdated).subscribe({ next: (found) => void repair(found).catch(console.error), error: console.error })
}

export const patchSettings = (patch: Partial<Tables['settings']>) => db.settings.update('settings', { ...patch, updatedAt: now() })

// --- Fahrzeuge ---

const allVehicles = async () => sortVehicles((await db.vehicle.toArray()).filter((v) => !v.deletedAt))

/** Wählt beim Start das Standardfahrzeug, sonst das zuletzt aktive. */
export async function initVehicle() {
  const settings = (await db.settings.get('settings')) ?? defaultSettings()
  setWantedVehicle(startVehicle(await allVehicles(), settings)?.id)
}

export async function selectVehicle(id: string) {
  setWantedVehicle(id)
  await patchSettings({ activeVehicleId: id })
}

/** Legt ein Fahrzeug samt eigenen Standardaufgaben an. */
export async function addVehicle(draft: Draft<Vehicle>): Promise<string> {
  if (!draft.name && !draft.make && !draft.model) throw new Error('Bitte eine Bezeichnung oder Hersteller und Modell angeben.')
  const id = crypto.randomUUID()
  const { id: _ignored, ...rest } = draft
  await db.transaction('rw', db.vehicle, db.tasks, async () => {
    await db.vehicle.add({ ...rest, id, kmLog: logKm(undefined, draft.currentKm, draft.kmDate), createdAt: now(), updatedAt: now() })
    await db.tasks.bulkAdd(defaultTasks(id))
  })
  return id
}

export type VehicleSale = Pick<Vehicle, 'soldDate' | 'soldPrice' | 'soldKm'>

/** Archivieren, als verkauft markieren oder reaktivieren. Daten bleiben vollständig erhalten. */
export async function setVehicleStatus(id: string, status: NonNullable<Vehicle['status']>, sale: VehicleSale = {}) {
  await db.transaction('rw', db.vehicle, db.settings, async () => {
    const vehicle = await db.vehicle.get(id)
    if (!vehicle) throw new Error('Dieses Fahrzeug wurde inzwischen gelöscht.')
    const next: Vehicle = { ...vehicle, status, updatedAt: now() }
    delete next.soldDate
    delete next.soldPrice
    delete next.soldKm
    if (status === 'Verkauft') {
      Object.assign(next, { soldDate: sale.soldDate, soldPrice: sale.soldPrice, soldKm: sale.soldKm })
      if (sale.soldKm !== undefined && sale.soldKm > (vehicle.currentKm ?? 0)) {
        Object.assign(next, { currentKm: sale.soldKm, kmDate: sale.soldDate, kmLog: logKm(vehicle, sale.soldKm, sale.soldDate) })
      }
    }
    await db.vehicle.put(next)
    if (!isActive(next) && (await db.settings.get('settings'))?.defaultVehicleId === id) await patchSettings({ defaultVehicleId: undefined })
  })
}

/** Was beim Löschen eines Fahrzeugs verloren geht. */
export async function vehicleContents(id: string) {
  let entries = 0
  let files = 0
  await db.transaction('r', OWNED_TABLES.map((t) => db.table(t)), async () => {
    for (const table of OWNED_TABLES) {
      const rows = await db.table(table).filter((r) => ownerOf(r) === id).toArray()
      if (table === 'attachments') files = rows.length
      else entries += rows.filter((r) => !r.deletedAt).length
    }
  })
  return { entries, files }
}

/** Endgültig, samt aller Datensätze und Dateien dieses Fahrzeugs. Alles oder nichts. */
export async function deleteVehicle(id: string) {
  await db.transaction('rw', [...TABLE_NAMES.map((t) => db.table(t)), db.files, db.syncRecords], async () => {
    const vehicles = await allVehicles()
    const blocked = deleteBlocker(vehicles, id)
    if (blocked) throw new Error(blocked)
    for (const table of OWNED_TABLES) {
      const keys = await db.table(table).filter((r) => ownerOf(r) === id).primaryKeys()
      if (table === 'attachments') await db.files.bulkDelete(keys as string[])
      await markGone(table, keys as string[])
      await db.table(table).bulkDelete(keys)
    }
    await markGone('vehicle', [id])
    await db.vehicle.delete(id)
    const settings = await db.settings.get('settings')
    const rest = vehicles.filter((v) => v.id !== id)
    await patchSettings({
      ...(settings?.defaultVehicleId === id ? { defaultVehicleId: undefined } : {}),
      ...(settings?.activeVehicleId === id ? { activeVehicleId: startVehicle(rest, {})?.id } : {}),
    })
  })
}

/** Ersetzt das Fahrzeugbild; ohne Bild wird es entfernt. */
export async function setVehicleImage(vehicleId: string, image?: Pick<NewDocument, 'name' | 'mime' | 'size' | 'dataUrl'>) {
  await db.transaction('rw', [...TABLE_NAMES.map((t) => db.table(t)), db.files, db.syncRecords], async () => {
    await requireVehicle(vehicleId)
    const old = await db.attachments.filter((a) => a.kind === 'vehicle' && ownerOf(a) === vehicleId).primaryKeys()
    await markGone('attachments', old as string[])
    await db.attachments.bulkDelete(old)
    await db.files.bulkDelete(old)
    if (image) await createDocument({ ...image, kind: 'vehicle', vehicleId, links: [{ table: 'vehicle', id: vehicleId }] })
  })
}

/**
 * Gibt einem Fahrzeug samt Einträgen und Verweisen eine neue ID. Nötig, wenn zwei Geräte vor
 * dem ersten Abgleich verschiedene Autos unter der ID des ersten Fahrzeugs geführt haben.
 */
export async function renameVehicle(from: string, to: string = crypto.randomUUID()) {
  await db.transaction('rw', [...TABLE_NAMES.map((t) => db.table(t)), ...syncMarkTables()], async () => {
    const vehicle = await db.vehicle.get(from)
    if (!vehicle) return
    const taskIdsNew = new Map<string, string>()
    for (const t of await db.tasks.toArray()) {
      if (ownerOf(t) === from && t.key && t.id === taskId(from, t.key)) taskIdsNew.set(t.id, taskId(to, t.key))
    }
    const moved = [`vehicle/${from}`]
    await db.vehicle.add({ ...vehicle, id: to, updatedAt: now() })
    await db.vehicle.delete(from)
    for (const table of OWNED_TABLES) {
      for (const record of (await db.table(table).toArray()) as (Base & { vehicleId?: string; links?: FileLink[]; linkIds?: string[] })[]) {
        if (ownerOf(record) !== from) continue
        moved.push(`${table}/${record.id}`)
        const id = (table === 'tasks' && taskIdsNew.get(record.id)) || record.id
        const next = { ...record, id, vehicleId: to, updatedAt: now() }
        if (next.links) {
          next.links = next.links.map((l) => l.table === 'vehicle' && l.id === from ? { ...l, id: to } : l.table === 'tasks' ? { ...l, id: taskIdsNew.get(l.id) ?? l.id } : l)
          next.linkIds = linkIdsOf(next.links)
        }
        if (id !== record.id) await db.table(table).delete(record.id)
        await db.table(table).put(next)
      }
    }
    // Ohne gemeinsame Vorgeschichte gelten die umgezogenen Datensätze als neu, nicht als gelöscht.
    await db.syncRecords.bulkDelete(moved)
    await db.syncConflicts.bulkDelete(moved)
    const settings = await db.settings.get('settings')
    await patchSettings({
      ...(settings?.defaultVehicleId === from ? { defaultVehicleId: to } : {}),
      ...(settings?.activeVehicleId === from ? { activeVehicleId: to } : {}),
    })
  })
  if (wantedVehicle() === from) setWantedVehicle(to)
}
