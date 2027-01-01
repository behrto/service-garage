import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext } from 'react'
import { db, type TableName, type Tables } from '../lib/db'
import { defaultSettings, defaultVehicle } from '../data/defaults'
import { annualRate, mileagePoints } from '../lib/calc/mileage'
import { today } from '../lib/format'
import { collectCosts, summarize } from '../lib/calc/costs'
import { setMileage, treadLimit, wear, wheelIntervals } from '../lib/calc/tires'
import { incompleteCosts } from '../lib/calc/modifications'
import { evaluateTasks, gearboxTitle } from '../lib/calc/tasks'

type Lists = { [K in Exclude<TableName, 'vehicle' | 'settings' | 'attachments'>]: Tables[K][] }
/** `attachments` sind nur die Metadaten der Dokumente, ohne Inhalte. */
export type Data = Lists & { vehicle: Tables['vehicle']; settings: Tables['settings']; attachments?: Tables['attachments'][] }

const alive = async <T extends { deletedAt?: string }>(q: Promise<T[]>) => (await q).filter((r) => !r.deletedAt)

export function useLoadData(): Data | undefined {
  return useLiveQuery(async () => {
    const vehicle = (await db.vehicle.get('vehicle')) ?? defaultVehicle()
    return {
      vehicle,
      settings: (await db.settings.get('settings')) ?? defaultSettings(),
      maintenance: await alive(db.maintenance.toArray()),
      tasks: (await alive(db.tasks.toArray())).map((t) => gearboxTitle(t, vehicle.transmission)),
      wheelSets: await alive(db.wheelSets.toArray()),
      tireChanges: await alive(db.tireChanges.toArray()),
      measurements: await alive(db.measurements.toArray()),
      brakes: await alive(db.brakes.toArray()),
      care: await alive(db.care.toArray()),
      expenses: await alive(db.expenses.toArray()),
      modifications: await alive(db.modifications.toArray()),
      attachments: await alive(db.attachments.toArray()),
    }
  })
}

export const DataContext = createContext<Data | null>(null)

export function useData() {
  const data = useContext(DataContext)
  if (!data) throw new Error('DataContext fehlt')
  return data
}

export function useTaskStates() {
  const { tasks, vehicle, settings, maintenance } = useData()
  const rate = annualRate(mileagePoints([
    { date: vehicle.handoverDate, km: vehicle.handoverKm },
    ...maintenance, ...(vehicle.kmLog ?? []),
    { date: vehicle.kmDate, km: vehicle.currentKm },
  ]).filter(p => p.date <= today()))
  return evaluateTasks(tasks, { today: today(), currentKm: vehicle.currentKm, annualKm: rate ?? vehicle.annualKm, soonKm: settings.soonKm, soonDays: settings.soonDays, maintenance })
}

export function useCosts() {
  const data = useData()
  const { currentKm, handoverKm } = data.vehicle
  const drivenKm = currentKm === undefined ? undefined : currentKm - (handoverKm ?? 0)
  const missing = data.maintenance.filter((e) => e.cost === undefined).length
  const asOf = today()
  const items = collectCosts(data, asOf)
  const missingMods = data.modifications.filter((m) => incompleteCosts(m, data)).length
  return { missing, missingMods, items, ...summarize(items, asOf, drivenKm), drivenKm }
}

/** Laufleistung und Verschleiß je Radsatz. */
export function useTires() {
  const { wheelSets, tireChanges, measurements, vehicle, settings } = useData()
  const intervals = wheelIntervals(tireChanges, wheelSets, vehicle.currentKm)
  return Object.fromEntries(wheelSets.map((set) => {
    const mileage = setMileage(set, intervals)
    const limit = treadLimit(set, settings)
    return [set.id, { set, mileage, limit, wear: wear(set, measurements, mileage, limit) }]
  }))
}
export type TireInfo = ReturnType<typeof useTires>[string]
