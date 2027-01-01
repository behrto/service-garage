/** Kennzahlen je Fahrzeug. Die Eingaben enthalten die Datensätze aller Fahrzeuge. */
import type { MaintenanceEntry, Settings, Vehicle } from '../../types'
import { collectCosts, summarize, type CostSources } from './costs'
import { annualRate, mileagePoints } from './mileage'
import { incompleteCosts } from './modifications'
import { evaluateTasks, gearboxTitle, type Context } from './tasks'
import { isActive, ownerOf } from './vehicles'
import type { RecurringTask, Modification } from '../../types'

export function taskContext(vehicle: Vehicle, maintenance: MaintenanceEntry[], settings: Pick<Settings, 'soonKm' | 'soonDays'>, today: string): Context {
  const rate = annualRate(mileagePoints([
    { date: vehicle.handoverDate, km: vehicle.handoverKm },
    ...maintenance, ...(vehicle.kmLog ?? []),
    { date: vehicle.kmDate, km: vehicle.currentKm },
  ]).filter((p) => p.date <= today))
  return { today, currentKm: vehicle.currentKm, annualKm: rate ?? vehicle.annualKm, soonKm: settings.soonKm, soonDays: settings.soonDays, maintenance }
}

/** Nach dem Verkauf werden keine weiteren Raten eines Zahlungsplans mehr fällig. */
export const costsAsOf = (vehicle: Vehicle, today: string) =>
  vehicle.status === 'Verkauft' && vehicle.soldDate && vehicle.soldDate < today ? vehicle.soldDate : today

export type GarageSources = Required<CostSources> & { vehicles: Vehicle[]; tasks: RecurringTask[]; modifications: Modification[] }

export function garageStats(all: GarageSources, settings: Pick<Settings, 'soonKm' | 'soonDays'>, today: string) {
  return all.vehicles.map((vehicle) => {
    const own = <T extends { vehicleId?: string }>(rows: T[]) => rows.filter((r) => ownerOf(r) === vehicle.id)
    const data = {
      maintenance: own(all.maintenance), tireChanges: own(all.tireChanges), wheelSets: own(all.wheelSets), brakes: own(all.brakes),
      care: own(all.care), expenses: own(all.expenses), modifications: own(all.modifications),
    }
    const costs = summarize(collectCosts(data, costsAsOf(vehicle, today)), today)
    // Archivierte und verkaufte Fahrzeuge erzeugen keine fälligen Aufgaben.
    const states = isActive(vehicle)
      ? evaluateTasks(own(all.tasks).map((t) => gearboxTitle(t, vehicle.transmission)), taskContext(vehicle, data.maintenance, settings, today))
      : []
    const count = (...status: string[]) => states.filter((s) => status.includes(s.status)).length
    return {
      vehicle,
      total: costs.total,
      thisYear: costs.thisYear,
      incomplete: data.maintenance.some((e) => e.cost === undefined) || data.modifications.some((m) => incompleteCosts(m, data)),
      next: states.find((s) => !s.task.sourceId && s.task.key !== 'hu' && (s.dueKm !== undefined || s.dueDate !== undefined)),
      hu: states.find((s) => s.task.key === 'hu'),
      overdue: count('overdue'),
      soon: count('soon'),
      open: count('never', 'open'),
    }
  })
}
export type GarageEntry = ReturnType<typeof garageStats>[number]
