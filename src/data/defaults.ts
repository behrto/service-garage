import type { RecurringTask, Settings, Vehicle } from '../types'

/** Neutrale Startwerte. Hier stehen bewusst keine persönlichen Daten. */
const stamp = '2000-01-01T00:00:00.000Z'
const base = (id: string) => ({ id, createdAt: stamp, updatedAt: stamp })

export const defaultVehicle = (): Vehicle => base('vehicle')

export const defaultSettings = (): Settings => ({ ...base('settings'), accent: '#e1141e', soonKm: 1000, soonDays: 30, setupDone: false })

const task = (id: string, title: string, category: string, rest: Partial<RecurringTask> = {}): RecurringTask => ({
  ...base(id), title, category, priority: 'mittel', ...rest,
})

const byMaker = 'Intervall nach Herstellervorgabe – bitte aus dem Serviceheft eintragen.'

export const defaultTasks = (): RecurringTask[] => [
  task('t-oil-level', 'Ölstand kontrollieren', 'Motor', { kmMin: 1000, kmMax: 2000, priority: 'hoch' }),
  task('t-oil-change', 'Ölwechsel', 'Motor', { kmMin: 10000, kmMax: 12000, months: 12, priority: 'hoch', linkOil: true }),
  task('t-pressure', 'Reifendruck kontrollieren', 'Reifen', { months: 1 }),
  task('t-tread', 'Reifenprofil kontrollieren', 'Reifen', { months: 2, monthsMax: 3 }),
  task('t-coolant', 'Kühlmittelstand kontrollieren', 'Motor', { months: 1, notes: 'Nur bei kaltem Motor.' }),
  task('t-washer', 'Scheibenwaschanlage kontrollieren', 'Allgemein', { months: 1, priority: 'niedrig' }),
  task('t-brakes', 'Bremsen Sichtprüfung', 'Bremsen', { priority: 'hoch', notes: 'Regelmäßig und beim Reifenwechsel.' }),
  task('t-battery', 'Batterie prüfen', 'Elektrik', { months: 12 }),
  task('t-cabin', 'Innenraumfilter', 'Filter', { notes: byMaker }),
  task('t-air', 'Luftfilter', 'Filter', { notes: byMaker }),
  task('t-plugs', 'Zündkerzen', 'Motor', { notes: byMaker }),
  task('t-brakefluid', 'Bremsflüssigkeit', 'Bremsen', { priority: 'hoch', notes: byMaker }),
  task('t-dsg', 'Getriebe-Service', 'Getriebe', { notes: 'Nach Herstellervorgabe und Getriebevariante.' }),
]
