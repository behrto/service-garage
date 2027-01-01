import Dexie from 'dexie'
import { z } from 'zod'
import { db, OWNED_TABLES, SYNC_TABLES, TABLE_NAMES, type TableName } from './db'
import { markRestored, syncMarkTables } from './sync/marks'
import { adoptData, FIRST_VEHICLE, sortVehicles, startVehicle } from './calc/vehicles'
import { setWantedVehicle } from './vehicleState'
import { defaultSettings, defaultVehicle } from '../data/defaults'
import { INTERVALS, FIXED_CATEGORIES, COST_CATEGORIES, MAINTENANCE_CATEGORIES, ANSWERS, APPROVALS, DOC_CATEGORIES, LINK_TABLES, MOD_CATEGORIES, MOD_STATUS, PHOTO_STAGES, VEHICLE_STATUS } from '../types'
import { safeLink } from './calc/modifications'
import { backupAttachment, migrateAttachment, type RawAttachment } from './calc/attachments'
import type { Attachment, LinkTable, StoredFile, Vehicle } from '../types'

const base = { id: z.string().min(1), createdAt: z.string(), updatedAt: z.string(), deletedAt: z.string().optional() }
const rec = <T extends z.ZodRawShape>(shape: T) => z.array(z.looseObject({ ...base, ...shape })).default([])
/** Datensätze eines Fahrzeugs. Ältere Dateien haben noch keine Angabe. */
const own = <T extends z.ZodRawShape>(shape: T) => rec({ vehicleId: z.string().min(1).optional(), ...shape })
const str = z.string()
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum muss das Format JJJJ-MM-TT haben')
const n = z.number()
const opt = <T extends z.ZodType>(t: T) => t.optional()

const monthDay = z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Stichtag muss das Format MM-TT haben')
const lead = z.number().int().min(0)
// Bewusst offen für unbekannte Angaben, damit Dateien neuerer Stände lesbar bleiben.
const reminders = z.looseObject({
  kinds: z.record(z.string(), z.looseObject({ off: z.boolean().optional(), days: lead.optional(), km: lead.optional() })).optional(),
  summerFrom: monthDay.optional(),
  winterFrom: monthDay.optional(),
})

const schema = z.object({
  app: z.literal('service-garage'),
  version: z.literal(1),
  exportedAt: str,
  data: z.object({
    vehicle: rec({
      currentKm: opt(n), handoverKm: opt(n), annualKm: opt(n), kmDate: opt(date),
      name: opt(str), plate: opt(str), vin: opt(str), purchaseDate: opt(date), purchasePrice: opt(n), status: opt(z.enum(VEHICLE_STATUS)), soldDate: opt(date), soldPrice: opt(n), soldKm: opt(n),
      listPrice: opt(n), valueBest: opt(n), valueReal: opt(n), valueWorst: opt(n), valueYears: opt(n),
    }),
    maintenance: own({ title: str, category: z.enum(MAINTENANCE_CATEGORIES), date: opt(date), km: opt(n), cost: opt(n) }),
    // Alte Dateien haben nur `entryId`, neuere `links`.
    attachments: own({
      entryId: opt(str), links: opt(z.array(z.object({ table: z.enum(LINK_TABLES), id: str }))), name: str, mime: str, size: n,
      dataUrl: z.string().startsWith('data:'), missing: opt(z.boolean()), kind: opt(z.enum(['photo', 'vehicle'])), stage: opt(z.enum(PHOTO_STAGES)),
      title: opt(str), category: opt(z.enum(DOC_CATEGORIES)), issuer: opt(str), docDate: opt(date), validUntil: opt(date), invoiceNumber: opt(str), amount: opt(n), km: opt(n), tags: opt(str), notes: opt(str),
    }),
    tasks: own({ key: opt(str), title: str, category: str, once: opt(z.boolean()), targetDate: opt(date), targetKm: opt(n), priority: z.enum(['hoch', 'mittel', 'niedrig']), kmMin: opt(n), kmMax: opt(n), months: opt(n), monthsMax: opt(n), lastDate: opt(date), lastKm: opt(n), sourceId: opt(str), autoTitle: opt(str), autoDate: opt(date), autoRemoved: opt(z.boolean()) }),
    wheelSets: own({ name: str, soldDate: opt(date), boughtDate: opt(date), price: opt(n), soldPrice: opt(n), initialKm: opt(n), initialTread: opt(n), soldKm: opt(n) }),
    tireChanges: own({ date, km: opt(n), wheelSetId: str, cost: opt(n), action: opt(z.enum(['Montage', 'Demontage'])) }),
    measurements: own({ date, wheelSetId: str, km: opt(n) }),
    brakes: own({ date, axle: z.enum(['vorne', 'hinten']), part: z.enum(['Beläge', 'Scheiben']), action: z.enum(['Kontrolle', 'Wechsel']), cost: opt(n) }),
    care: own({ type: str, date, cost: opt(n) }),
    expenses: own({ category: z.enum(COST_CATEGORIES), date, amount: n, km: opt(n), liters: opt(n), fill: opt(z.enum(['Voll', 'Teil'])), station: opt(str), fuelType: opt(str),
      interval: opt(z.enum(INTERVALS)), endDate: opt(z.iso.date()),
    }).refine(rows => rows.every(e => !e.interval || (
      FIXED_CATEGORIES.some(c => c === e.category) && e.amount > 0 && z.iso.date().safeParse(e.date).success &&
      (!e.endDate || e.endDate >= e.date)
    )), 'Ungültiger Fixkostenplan'),
    modifications: own({
      title: str, category: z.enum(MOD_CATEGORIES), status: z.enum(MOD_STATUS), linkedIds: z.array(str).default([]), noAutoTasks: opt(z.boolean()),
      link: opt(str.transform(safeLink)), km: opt(n), price: opt(n), installCost: opt(n), otherCost: opt(n), soldPrice: opt(n), refund: opt(n),
      plannedDate: opt(date), purchaseDate: opt(date), installDate: opt(date), warrantyEnd: opt(date), checkDate: opt(date), registeredDate: opt(date), soldDate: opt(date), refundDate: opt(date),
      ...Object.fromEntries(APPROVALS.map(([key]) => [key, opt(z.enum(ANSWERS))])),
    }),
    // Bewusst ohne „mindestens ein Betrag“: Nach dem Zusammenführen zweier Geräte darf kein Datensatz das ganze Backup unlesbar machen.
    valuations: own({ date, km: opt(n), market: opt(n.min(0)), dealer: opt(n.min(0)), private: opt(n.min(0)), source: opt(str), notes: opt(str) }),
    settings: rec({ accent: z.string().regex(/^#[0-9a-fA-F]{6}$/), soonKm: n, soonDays: n, setupDone: z.boolean(), lastBackup: opt(str), hiddenTiles: opt(z.array(str)), treadSummer: opt(n), treadWinter: opt(n), activeVehicleId: opt(str), defaultVehicleId: opt(str), reminders: opt(reminders) }),
  }),
})
export type Backup = z.infer<typeof schema>

export function parseBackup(text: string): Backup {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error('Die Datei ist kein gültiges JSON.')
  }
  if ((json as { kind?: unknown } | null)?.kind === 'sync') throw new Error('Das ist eine Abgleichdatei. Bitte unter „Geräte abgleichen“ laden, dort wird zusammengeführt statt ersetzt.')
  const r = schema.safeParse(json)
  if (!r.success) {
    const issue = r.error.issues[0]
    if (issue.path[0] === 'app') throw new Error('Das ist keine Backup-Datei von Service Garage.')
    if (issue.path[0] === 'version') throw new Error('Diese Backup-Version wird nicht unterstützt.')
    throw new Error(`Die Backup-Datei ist fehlerhaft bei „${issue.path.join('.')}“: ${issue.message}`)
  }
  return r.data
}

/** Liest alles in einer Transaktion, damit Metadaten und Inhalte zusammenpassen. */
export async function createBackup() {
  const data = await db.transaction('r', [...TABLE_NAMES.map(t => db.table(t)), db.files], async () => {
    const tables: Record<string, unknown[]> = Object.fromEntries(await Promise.all(TABLE_NAMES.map(async t => [t, await db.table(t).toArray()])))
    const attachments = tables.attachments as Attachment[]
    const files = await db.files.bulkGet(attachments.map(a => a.id))
    tables.attachments = attachments.map((a, i) => backupAttachment(a, files[i]?.dataUrl))
    return tables
  })
  return { app: 'service-garage', version: 1, exportedAt: new Date().toISOString(), data } as unknown as Backup
}

/** Namen der Anhänge, zu denen kein Inhalt vorhanden ist. */
export const missingFiles = (backup: Backup) => backup.data.attachments.filter(a => a.missing).map(a => a.name)

/** Fahrzeuge, auf die Einträge verweisen, die aber in der Datei fehlen. */
export function unknownVehicles(backup: Backup) {
  const known = new Set(backup.data.vehicle.map(v => v.id))
  const used = OWNED_TABLES.flatMap(t => (backup.data[t] as { vehicleId?: string }[]).flatMap(r => r.vehicleId ?? []))
  return [...new Set(used)].filter(id => !known.has(id) && (known.size > 0 || id !== FIRST_VEHICLE))
}

/** Bereitet die Anhänge eines Backups für die Datenbank auf. */
export function splitAttachments(data: Backup['data']) {
  const ids = (rows: { id: string }[]) => new Set(rows.map(r => r.id))
  const [maintenance, modifications] = [ids(data.maintenance), ids(data.modifications)]
  const tableOf = (id: string): LinkTable | undefined => maintenance.has(id) ? 'maintenance' : modifications.has(id) ? 'modifications' : undefined
  const parts = data.attachments.map(a => migrateAttachment(a as unknown as RawAttachment, tableOf))
  return {
    attachments: parts.map(p => p.meta),
    files: parts.flatMap(p => p.dataUrl === undefined ? [] : [{ id: p.meta.id, dataUrl: p.dataUrl }]),
  }
}

/** Ersetzt alle lokalen Daten. Schlägt etwas fehl, bleibt der alte Stand erhalten. */
export async function restoreBackup(backup: Backup) {
  const { attachments, files } = splitAttachments(backup.data)
  const data = adoptData({ ...backup.data, attachments } as unknown as Record<TableName, object[]>, new Date().toISOString())
  await db.transaction('rw', [...TABLE_NAMES.map((t) => db.table(t)), db.files, ...syncMarkTables()], async () => {
    await markRestored()
    for (const t of TABLE_NAMES) {
      await db.table(t).clear()
      await db.table(t).bulkAdd(data[t])
    }
    await db.files.clear()
    await db.files.bulkAdd(files)
    if (!data.vehicle.length) await db.vehicle.add(defaultVehicle())
    const settings = { ...defaultSettings(), ...(await db.settings.get('settings')), setupDone: true }
    // Ungültige Verweise auf Fahrzeuge fallen auf ein vorhandenes zurück.
    const vehicles = sortVehicles((await db.vehicle.toArray()) as Vehicle[])
    if (!vehicles.some(v => v.id === settings.defaultVehicleId)) delete settings.defaultVehicleId
    if (!vehicles.some(v => v.id === settings.activeVehicleId)) settings.activeVehicleId = startVehicle(vehicles, settings)?.id
    await db.settings.put(settings)
  })
  const settings = await db.settings.get('settings')
  setWantedVehicle(startVehicle(sortVehicles(await db.vehicle.toArray()), settings ?? {})?.id)
}

/**
 * Notausgang, falls sich die Datenbank nicht auf die neue Version umstellen lässt:
 * öffnet sie unverändert und erstellt ein Backup im gespeicherten Stand.
 */
export async function createRawBackup() {
  const raw = new Dexie('service-garage')
  await raw.open()
  try {
    const data: Record<string, unknown[]> = {}
    for (const table of raw.tables) if (!SYNC_TABLES.includes(table.name)) data[table.name] = await table.toArray()
    // Ist schon umgestellt, gehören die Inhalte für das Backup wieder an die Anhänge.
    if (data.files) {
      const content = new Map((data.files as StoredFile[]).map(f => [f.id, f.dataUrl]))
      data.attachments = (data.attachments as Attachment[]).map(a => backupAttachment(a, content.get(a.id)))
      delete data.files
    }
    return JSON.stringify({ app: 'service-garage', version: 1, exportedAt: new Date().toISOString(), data })
  } finally {
    raw.close()
  }
}

export async function importFile(file: File, beforeRestore?: () => void): Promise<boolean> {
  const backup = parseBackup(await file.text())
  const when = new Date(backup.exportedAt).toLocaleDateString('de-DE')
  const missing = missingFiles(backup).length
  const warning = (missing ? `\n\nAchtung: Bei ${missing} Datei(en) fehlt in diesem Backup der Inhalt.` : '') +
    (unknownVehicles(backup).length ? '\n\nEinige Einträge gehören zu einem Fahrzeug, das in der Datei fehlt. Sie werden getrennt unter „Wiederhergestelltes Fahrzeug“ abgelegt.' : '')
  const cloud = (await db.syncMeta.get('sync'))?.provider ? '\n\nDie Daten in der Cloud und auf anderen Geräten bleiben unverändert. Vor dem nächsten Abgleich entscheidest du, wie es weitergeht.' : ''
  if (!window.confirm(`Backup vom ${when} einspielen?\n\nAlle aktuell in diesem Browser gespeicherten Daten werden ersetzt.${warning}${cloud}`)) return false
  beforeRestore?.()
  await restoreBackup(backup)
  return true
}
