import Dexie, { type Table } from 'dexie'
import type { Attachment, BrakeRecord, CareEntry, Expense, MaintenanceEntry, Modification, RecurringTask, Settings, TireChange, TireMeasurement, Vehicle, WheelSet } from '../types'
import { defaultSettings, defaultTasks, defaultVehicle } from '../data/defaults'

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
  settings: Settings
}
export type TableName = keyof Tables

export const TABLE_NAMES: TableName[] = ['vehicle', 'maintenance', 'attachments', 'tasks', 'wheelSets', 'tireChanges', 'measurements', 'brakes', 'care', 'expenses', 'modifications', 'settings']

export const db = new Dexie('service-garage') as Dexie & { [K in TableName]: Table<Tables[K], string> }

// Bereits ausgelieferte Versionen bleiben unverändert; neue Tabellen kommen als neue Version dazu.
const V1: TableName[] = ['vehicle', 'maintenance', 'attachments', 'tasks', 'wheelSets', 'tireChanges', 'measurements', 'brakes', 'care', 'expenses', 'settings']
db.version(1).stores(Object.fromEntries(V1.map((n) => [n, n === 'attachments' ? 'id, entryId' : 'id'])))
db.version(2).stores({ modifications: 'id' })

db.on('populate', (tx) => {
  tx.table('vehicle').add(defaultVehicle())
  tx.table('settings').add(defaultSettings())
  tx.table('tasks').bulkAdd(defaultTasks())
})
