import type { MaintenanceEntry } from '../../types'
import type { InvoiceValues } from './parse'

/** Derselbe Termin: gleiche Kategorie und gleiches Datum oder fast gleicher Kilometerstand. */
// Ein „ca.“-Eintrag ohne Datum darf weiter abweichen.
export const findSameEntry = (entries: MaintenanceEntry[], v: InvoiceValues) =>
  entries.find((e) => e.category === v.category && ((v.date !== undefined && e.date === v.date) || (v.km !== undefined && e.km !== undefined && Math.abs(e.km - v.km) <= (e.kmApprox && !e.date ? 500 : 50))))

/** Entfernt Merkzettel wie „… noch unbekannt.“, die sich mit der Rechnung erledigen. */
const dropPlaceholders = (notes?: string) =>
  notes?.split(/(?<=\.)\s+/).filter((s) => !/noch (unbekannt|einzutragen)/i.test(s)).join(' ') || undefined

/** Selbst eingetragene Werte bleiben, die Rechnung füllt nur Lücken. Ein „ca.“-Kilometerstand wird ersetzt. */
export function mergeEntry(old: MaintenanceEntry, v: InvoiceValues): MaintenanceEntry {
  const merged = { ...v, ...old }
  merged.notes = dropPlaceholders(old.notes) ?? v.notes
  // Steht nur der Name der Werkstatt da, kommt die Adresse von der Rechnung dazu.
  if (old.workshop && v.workshop?.startsWith(old.workshop)) merged.workshop = v.workshop
  if (old.kmApprox && v.km !== undefined) Object.assign(merged, { km: v.km, kmApprox: false })
  return merged
}
