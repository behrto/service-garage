export interface KmPoint {
  date: string
  km: number
}

/** Merkt sich einen Stand. Eine zweite Angabe am selben Tag ersetzt die erste (Tippfehler). */
export const addKm = (log: KmPoint[], point: KmPoint): KmPoint[] =>
  [...log.filter((p) => p.date !== point.date), point].sort((a, b) => a.date.localeCompare(b.date))

/** Alle bekannten Stände aus beliebigen Einträgen, je Tag der höchste. */
export function mileagePoints(entries: { date?: string; km?: number }[]): KmPoint[] {
  const byDay = new Map<string, number>()
  for (const { date, km } of entries) {
    if (date && km !== undefined) byDay.set(date, Math.max(km, byDay.get(date) ?? 0))
  }
  return [...byDay].map(([date, km]) => ({ date, km })).sort((a, b) => a.date.localeCompare(b.date))
}
