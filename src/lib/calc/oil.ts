import type { MaintenanceEntry } from '../../types'

export const oilChanges = (entries: MaintenanceEntry[]) =>
  entries
    .filter((e) => e.category === 'Ölwechsel')
    .sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || (a.date ?? '').localeCompare(b.date ?? ''))

/** Neuester Ölwechsel: höchster Kilometerstand, sonst jüngstes Datum. */
export function lastOilChange(entries: MaintenanceEntry[]) {
  return entries
    .filter((e) => e.category === 'Ölwechsel')
    .sort((a, b) => (b.km ?? -1) - (a.km ?? -1) || (b.date ?? '').localeCompare(a.date ?? ''))[0]
}

export function oilIntervals(entries: MaintenanceEntry[]) {
  const withKm = oilChanges(entries).filter((e) => e.km !== undefined)
  return withKm.slice(1).map((e, i) => ({
    from: withKm[i],
    to: e,
    km: e.km! - withKm[i].km!,
    approx: Boolean(e.kmApprox || withKm[i].kmApprox),
  }))
}

export const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined)
