import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useContext, useLayoutEffect, useSyncExternalStore } from 'react'
import type { Table } from 'dexie'
import { db, OWNED_TABLES, type TableName, type Tables } from '../lib/db'
import { defaultSettings, defaultVehicle } from '../data/defaults'
import { costsAsOf, taskContext } from '../lib/calc/garage'
import { pickVehicle, sortVehicles } from '../lib/calc/vehicles'
import { setShownVehicle, subscribeVehicle, wantedVehicle } from '../lib/vehicleState'
import { today } from '../lib/format'
import { collectCosts, summarize } from '../lib/calc/costs'
import { setMileage, treadLimit, wear, wheelIntervals } from '../lib/calc/tires'
import { incompleteCosts } from '../lib/calc/modifications'
import { evaluateTasks, gearboxTitle } from '../lib/calc/tasks'
import { analyzeValue } from '../lib/calc/value'

type Lists = { [K in Exclude<TableName, 'vehicle' | 'settings' | 'attachments'>]: Tables[K][] }
/** `attachments` sind nur die Metadaten der Dokumente, ohne Inhalte. */
export type Data = Omit<Lists, 'valuations'> & { valuations?: Tables['valuations'][]; vehicle: Tables['vehicle']; vehicles?: Tables['vehicle'][]; settings: Tables['settings']; attachments?: Tables['attachments'][] }

const alive = (r: { deletedAt?: string }) => !r.deletedAt

/**
 * Die Daten des gewählten Fahrzeugs. Nur hier wird für die Seiten nach Fahrzeug gefiltert.
 * Wichtig: ausschließlich Dexie-Abfragen direkt abwarten. Hinter einer eigenen `async`-Funktion
 * verliert `liveQuery` die Beobachtung und die Ansicht aktualisiert sich nicht mehr.
 */
export async function loadData(wanted?: string) {
  const vehicles = sortVehicles((await db.vehicle.toArray()).filter(alive))
  const settings = (await db.settings.get('settings')) ?? defaultSettings()
  const vehicle = pickVehicle(vehicles, wanted, settings.activeVehicleId) ?? defaultVehicle()
  const own = <K extends (typeof OWNED_TABLES)[number]>(table: K) => (db[table] as Table<Tables[K]>).where('vehicleId').equals(vehicle.id).filter(alive).toArray()
  return {
    vehicle,
    vehicles,
    settings,
    maintenance: await own('maintenance'),
    tasks: (await own('tasks')).map((t) => gearboxTitle(t, vehicle.transmission)),
    wheelSets: await own('wheelSets'),
    tireChanges: await own('tireChanges'),
    measurements: await own('measurements'),
    brakes: await own('brakes'),
    care: await own('care'),
    expenses: await own('expenses'),
    modifications: await own('modifications'),
    valuations: await own('valuations'),
    attachments: await own('attachments'),
  }
}

export function useLoadData(): Data | undefined {
  const wanted = useSyncExternalStore(subscribeVehicle, wantedVehicle)
  const data = useLiveQuery(() => loadData(wanted), [wanted])
  // Gespeichert wird immer in das Fahrzeug, das gerade zu sehen ist.
  const shown = data?.vehicle.id
  useLayoutEffect(() => {
    if (shown) setShownVehicle(shown)
  }, [shown])
  return data
}

/** Alle Fahrzeuge für die Garage, die als einzige Ansicht mehrere zusammen zeigt. */
export function useGarage() {
  return useLiveQuery(async () => ({
    vehicles: sortVehicles((await db.vehicle.toArray()).filter(alive)),
    maintenance: await db.maintenance.filter(alive).toArray(),
    tasks: await db.tasks.filter(alive).toArray(),
    wheelSets: await db.wheelSets.filter(alive).toArray(),
    tireChanges: await db.tireChanges.filter(alive).toArray(),
    brakes: await db.brakes.filter(alive).toArray(),
    care: await db.care.filter(alive).toArray(),
    expenses: await db.expenses.filter(alive).toArray(),
    modifications: await db.modifications.filter(alive).toArray(),
    images: await db.attachments.filter((a) => a.kind === 'vehicle').toArray(),
  }))
}

export const DataContext = createContext<Data | null>(null)

export function useData() {
  const data = useContext(DataContext)
  if (!data) throw new Error('DataContext fehlt')
  return data
}

export function useTaskStates() {
  const { tasks, vehicle, settings, maintenance } = useData()
  return evaluateTasks(tasks, taskContext(vehicle, maintenance, settings, today()))
}

export function useCosts() {
  const data = useData()
  const { currentKm, handoverKm } = data.vehicle
  const drivenKm = currentKm === undefined ? undefined : currentKm - (handoverKm ?? 0)
  const missing = data.maintenance.filter((e) => e.cost === undefined).length
  const asOf = today()
  const items = collectCosts(data, costsAsOf(data.vehicle, asOf))
  const missingMods = data.modifications.filter((m) => incompleteCosts(m, data)).length
  return { missing, missingMods, items, ...summarize(items, asOf, drivenKm), drivenKm }
}

/** Wertentwicklung des gewählten Fahrzeugs. */
export function useValue() {
  const data = useData()
  return analyzeValue(data.vehicle, data.valuations ?? [], data, today())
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
