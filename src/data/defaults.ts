import type { RecurringTask, Settings, Vehicle } from '../types'
import { FIRST_VEHICLE, taskId } from '../lib/calc/vehicles'

/** Neutrale Startwerte. Hier stehen bewusst keine persönlichen Daten. */
const stamp = '2000-01-01T00:00:00.000Z'
const base = (id: string) => ({ id, createdAt: stamp, updatedAt: stamp })

export const defaultVehicle = (): Vehicle => base('vehicle')

export const defaultSettings = (): Settings => ({ ...base('settings'), accent: '#e1141e', soonKm: 1000, soonDays: 30, setupDone: false })

type Template = [key: string, title: string, category: string, rest?: Partial<RecurringTask>]

const byMaker = 'Intervall nach Herstellervorgabe – bitte aus dem Serviceheft eintragen.'

const TASKS: Template[] = [
  ['oil-level', 'Ölstand kontrollieren', 'Motor', { kmMin: 1000, kmMax: 2000, priority: 'hoch' }],
  ['oil-change', 'Ölwechsel', 'Motor', { kmMin: 10000, kmMax: 12000, months: 12, priority: 'hoch', linkOil: true }],
  ['pressure', 'Reifendruck kontrollieren', 'Reifen', { months: 1 }],
  ['tread', 'Reifenprofil kontrollieren', 'Reifen', { months: 2, monthsMax: 3 }],
  ['coolant', 'Kühlmittelstand kontrollieren', 'Motor', { months: 1, notes: 'Nur bei kaltem Motor.' }],
  ['washer', 'Scheibenwaschanlage kontrollieren', 'Allgemein', { months: 1, priority: 'niedrig' }],
  ['brakes', 'Bremsen Sichtprüfung', 'Bremsen', { priority: 'hoch', notes: 'Regelmäßig und beim Reifenwechsel.' }],
  ['battery', 'Batterie prüfen', 'Elektrik', { months: 12 }],
  ['cabin', 'Innenraumfilter', 'Filter', { notes: byMaker }],
  ['air', 'Luftfilter', 'Filter', { notes: byMaker }],
  ['plugs', 'Zündkerzen', 'Motor', { notes: byMaker }],
  ['brakefluid', 'Bremsflüssigkeit', 'Bremsen', { priority: 'hoch', notes: byMaker }],
  ['dsg', 'Getriebe-Service', 'Getriebe', { notes: 'Nach Herstellervorgabe und Getriebevariante.' }],
]

/** Standardaufgaben eines Fahrzeugs. */
export const defaultTasks = (vehicleId = FIRST_VEHICLE): RecurringTask[] => TASKS.map(([key, title, category, rest]) => ({
  ...base(taskId(vehicleId, key)), key, vehicleId, title, category, priority: 'mittel', ...rest,
}))
