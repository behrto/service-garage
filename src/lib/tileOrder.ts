/**
 * Verbindet die gespeicherte Reihenfolge mit den aktuellen Kacheln (wie in Findash):
 * Unbekannte fallen weg, neue erscheinen vor dem Nachbarn, vor dem sie auch ab Werk stehen.
 */
export function reconcileOrder<T extends string>(stored: string[] | undefined, all: readonly T[]): T[] {
  const result = (stored ?? []).filter((id): id is T => (all as readonly string[]).includes(id))
  all.forEach((id, i) => {
    if (result.includes(id)) return
    const next = all.slice(i + 1).find((other) => result.includes(other))
    result.splice(next === undefined ? result.length : result.indexOf(next), 0, id)
  })
  return result
}

/** Kacheln, die der Nutzer in den Einstellungen ausblenden kann. */
export const OPTIONAL_TILES = { tires: 'Montierter Radsatz', mods: 'Umbauten & Zubehör', reminders: 'Erinnerungen', value: 'Fahrzeugwert', loss: 'Wertverlust', economic: 'Gesamtkosten inkl. Wertverlust', effectiveKm: 'Effektive Kosten pro km' } as const

/** Lässt ausgeblendete und leere Kacheln weg. */
export const visibleTiles = <T>(tiles: Record<string, T | undefined>, hidden: string[] = []) =>
  Object.fromEntries(Object.entries(tiles).filter(([id, tile]) => tile && !hidden.includes(id))) as Record<string, T>
