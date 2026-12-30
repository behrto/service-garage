import Dexie, { type Table } from 'dexie'
import type { Attachment, BrakeRecord, CareEntry, Expense, MaintenanceEntry, RecurringTask, Settings, TireChange, TireMeasurement, Vehicle, WheelSet } from '../types'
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
  settings: Settings
}
export type TableName = keyof Tables

export const TABLE_NAMES: TableName[] = ['vehicle', 'maintenance', 'attachments', 'tasks', 'wheelSets', 'tireChanges', 'measurements', 'brakes', 'care', 'expenses', 'settings']

export const db = new Dexie('service-garage') as Dexie & { [K in TableName]: Table<Tables[K], string> }

db.version(1).stores(Object.fromEntries(TABLE_NAMES.map((n) => [n, n === 'attachments' ? 'id, entryId' : 'id'])))

db.on('populate', (tx) => {
  tx.table('vehicle').add(defaultVehicle())
  tx.table('settings').add(defaultSettings())
  tx.table('tasks').bulkAdd(defaultTasks())
})
