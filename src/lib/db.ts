import Dexie, { type Table } from 'dexie'
import { migrateAttachment } from './calc/attachments'
import { adoptRecord } from './calc/vehicles'
import type { Attachment, BrakeRecord, CareEntry, Expense, MaintenanceEntry, Modification, RecurringTask, Settings, StoredFile, TireChange, TireMeasurement, Valuation, Vehicle, WheelSet } from '../types'
import { defaultSettings, defaultTasks, defaultVehicle } from '../data/defaults'
import type { Meta } from './sync/cycle'
import type { Conflict, Tracked } from './sync/engine'

export interface Tables {
  vehicle: Vehicle
  maintenance: MaintenanceEntry
  attachments: Attachment
  tasks: RecurringTask
  wheelSets: WheelSet
  tireChanges: TireChange
  measurements: TireMeasurement
  brakes: BrakeRecord
  care: CareEntry
  expenses: Expense
  modifications: Modification
  valuations: Valuation
  settings: Settings
}
export type TableName = keyof Tables

export const TABLE_NAMES: TableName[] = ['vehicle', 'maintenance', 'attachments', 'tasks', 'wheelSets', 'tireChanges', 'measurements', 'brakes', 'care', 'expenses', 'modifications', 'valuations', 'settings']

/** Tabellen, deren Datensätze zu genau einem Fahrzeug gehören (`vehicleId`). */
export const OWNED_TABLES = TABLE_NAMES.filter((t): t is Exclude<TableName, 'vehicle' | 'settings'> => t !== 'vehicle' && t !== 'settings')

/** `files` steht bewusst nicht in TABLE_NAMES: Im Backup liegt der Inhalt am Anhang. */
export const db = new Dexie('service-garage') as Dexie & { [K in TableName]: Table<Tables[K], string> } & { files: Table<StoredFile, string> } & SyncTables

/** Nur auf diesem Gerät: Stand des Abgleichs. Nicht in TABLE_NAMES und nie im Backup. */
interface SyncTables {
  syncMeta: Table<Meta, string>
  syncRecords: Table<Tracked, string>
  syncConflicts: Table<Conflict, string>
}
export const SYNC_TABLES = ['syncMeta', 'syncRecords', 'syncConflicts']

// Bereits ausgelieferte Versionen bleiben unverändert; neue Tabellen kommen als neue Version dazu.
const V1: TableName[] = ['vehicle', 'maintenance', 'attachments', 'tasks', 'wheelSets', 'tireChanges', 'measurements', 'brakes', 'care', 'expenses', 'settings']
db.version(1).stores(Object.fromEntries(V1.map((n) => [n, n === 'attachments' ? 'id, entryId' : 'id'])))
db.version(2).stores({ modifications: 'id' })
// Version 3: Inhalte wandern nach `files`, `entryId` wird zu `links`. Alles in einer Transaktion,
// ein Fehler lässt den alten Stand unverändert. Immer nur ein Anhang liegt im Speicher.
db.version(3).stores({ attachments: 'id, *linkIds', files: 'id' }).upgrade(async (tx) => {
  for (const id of await tx.table('attachments').toCollection().primaryKeys()) await convertAttachment((name) => tx.table(name), id as string)
})

const V4_OWNED: TableName[] = ['maintenance', 'attachments', 'tasks', 'wheelSets', 'tireChanges', 'measurements', 'brakes', 'care', 'expenses', 'modifications']

// Version 4: mehrere Fahrzeuge. Alles Vorhandene, auch Gelöschtes, gehört dem ersten Fahrzeug.
db.version(4).stores({
  ...Object.fromEntries(['maintenance', 'tasks', 'wheelSets', 'tireChanges', 'measurements', 'brakes', 'care', 'expenses', 'modifications'].map((n) => [n, 'id, vehicleId'])),
  attachments: 'id, *linkIds, vehicleId',
}).upgrade(async (tx) => {
  // Feste Liste: Später hinzugekommene Tabellen gibt es in dieser Version noch nicht.
  for (const table of V4_OWNED) await tx.table(table).toCollection().modify((r) => adoptRecord(table, r))
})

// Version 5: nur neue Tabellen für den Abgleich, vorhandene Daten bleiben unberührt.
db.version(5).stores({ syncMeta: 'id', syncRecords: 'key', syncConflicts: 'key' })

// Version 6: nur die neue Tabelle für Bewertungen.
db.version(6).stores({ valuations: 'id, vehicleId' })

/** Höchste Version, die dieser Stand kennt. Mit jeder neuen `db.version` mitziehen. */
export const SCHEMA_VERSION = 6

/**
 * Dexie öffnet auch eine Datenbank einer neueren App-Version. Damit alter Code nicht darauf
 * schreibt, bricht der Start dann ab. Dexie zählt nativ in Zehnerschritten.
 */
export function assertKnownSchema() {
  if (Math.floor(db.backendDB().version / 10) <= SCHEMA_VERSION) return
  db.close()
  throw new Error('VersionError: Die Daten stammen von einer neueren Version der App. Bitte zuerst aktualisieren.')
}

/** Stellt einen Anhang im alten Format um. Muss innerhalb einer Transaktion laufen. */
export async function convertAttachment(table: (name: string) => Table, id: string) {
  const old = await table('attachments').get(id)
  if (!old) return
  const entryId: string | undefined = old.entryId || undefined
  const target = !entryId ? undefined
    : (await table('maintenance').get(entryId)) ? 'maintenance' as const
      : (await table('modifications').get(entryId)) ? 'modifications' as const : undefined
  const { meta, dataUrl } = migrateAttachment(old, () => target)
  if (dataUrl !== undefined) await table('files').put({ id, dataUrl })
  await table('attachments').put(meta)
}

db.on('populate', (tx) => {
  tx.table('vehicle').add(defaultVehicle())
  tx.table('settings').add(defaultSettings())
  tx.table('tasks').bulkAdd(defaultTasks())
})
