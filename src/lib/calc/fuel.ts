import type { Expense } from '../../types'

export function fuelStats(expenses: Expense[]) {
  const entries = expenses.filter(e => e.category === 'Kraftstoff' && !e.deletedAt)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.km ?? 0) - (b.km ?? 0))
  const intervals = new Map<string, { km: number; consumption: number }>()
  let total = 0, liters = 0, priced = 0
  let distance = 0, consumed = 0, cost = 0
  let start: number | undefined, previous: number | undefined
  let pendingLiters = 0, pendingCost = 0
  for (const e of entries) {
    total += e.amount
    if (e.liters && e.liters > 0) {
      liters += e.liters
      priced += e.amount
    }
    // Unbekannte Alteinträge und Lücken unterbrechen die Messreihe.
    const invalid = e.km === undefined || !e.fill || !e.liters || e.liters <= 0 ||
      (previous !== undefined && e.km <= previous)
    previous = e.km
    if (invalid) {
      start = undefined
      continue
    }
    if (start !== undefined && e.liters && e.km !== undefined) {
      pendingLiters += e.liters
      pendingCost += e.amount
      if (e.fill === 'Voll') {
        const km = e.km - start
        intervals.set(e.id, { km, consumption: pendingLiters * 100 / km })
        distance += km
        consumed += pendingLiters
        cost += pendingCost
      }
    }
    if (e.fill === 'Voll') {
      start = e.km
      pendingLiters = pendingCost = 0
    }
  }
  return {
    entries: entries.reverse(), total, liters, distance, intervals,
    price: liters ? priced / liters : undefined,
    consumption: distance ? consumed * 100 / distance : undefined,
    per100: distance ? cost * 100 / distance : undefined,
  }
}
