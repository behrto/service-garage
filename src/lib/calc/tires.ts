import type { TireChange } from '../../types'

/** Laufleistung je Radsatz: die Strecke ab einem Wechsel zählt für den dabei montierten Satz. */
export function tireMileage(changes: TireChange[], currentKm?: number, soldIds: string[] = []): Record<string, number> {
  const sorted = [...changes].sort((a, b) => a.km - b.km || a.date.localeCompare(b.date))
  const result: Record<string, number> = {}
  sorted.forEach((c, i) => {
    // Ein verkaufter Satz sammelt nach seinem letzten Wechsel keine Kilometer mehr.
    const end = sorted[i + 1]?.km ?? (soldIds.includes(c.wheelSetId) ? c.km : currentKm ?? c.km)
    result[c.wheelSetId] = (result[c.wheelSetId] ?? 0) + Math.max(0, end - c.km)
  })
  return result
}
