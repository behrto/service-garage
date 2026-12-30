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
