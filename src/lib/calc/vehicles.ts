/** Regeln rund um mehrere Fahrzeuge: Zuordnung, Auswahl und Bezeichnung. */
import type { LinkTable, Vehicle } from '../../types'

/** Das erste Fahrzeug behält seine ID; ihm gehört alles, was vor mehreren Fahrzeugen entstand. */
export const FIRST_VEHICLE = 'vehicle'

/** Standardaufgaben. Beim ersten Fahrzeug behalten sie ihre alten IDs `t-<key>`. */
export const STANDARD_TASK_KEYS = ['oil-level', 'oil-change', 'pressure', 'tread', 'coolant', 'washer', 'brakes', 'battery', 'cabin', 'air', 'plugs', 'brakefluid', 'dsg', 'hu']

export const taskId = (vehicleId: string, key: string) => (vehicleId === FIRST_VEHICLE ? `t-${key}` : `${vehicleId}:${key}`)

const LEGACY_KEYS = new Map(STANDARD_TASK_KEYS.map((key) => [taskId(FIRST_VEHICLE, key), key]))

export const ownerOf = (record: { vehicleId?: string }) => record.vehicleId || FIRST_VEHICLE

/** Felder, die zur Zuordnung eines älteren Datensatzes gelesen werden. */
export interface Loose {
  id: string
  vehicleId?: string
  key?: string
  sourceId?: string
  wheelSetId?: string
  links?: { table: LinkTable; id: string }[]
}

export type Lookup = (table: string, id: string) => { vehicleId?: string } | undefined

/** Datensätze, aus denen sich die Zugehörigkeit eines anderen ableiten lässt. */
export function parentsOf(table: string, r: Loose): { table: string; id: string }[] {
  if (table === 'attachments') return r.links ?? []
  if ((table === 'tireChanges' || table === 'measurements') && r.wheelSetId) return [{ table: 'wheelSets', id: r.wheelSetId }]
  if (table === 'tasks' && r.sourceId) return [{ table: 'modifications', id: r.sourceId }]
  return []
}

export const needsAdoption = (table: string, r: Loose) => !r.vehicleId || (table === 'tasks' && !r.key && LEGACY_KEYS.has(r.id))

/**
 * Ergänzt fehlende Angaben an einem Datensatz (Umstellung, Import, Nachzügler aus alten Tabs).
 * Gehört er erkennbar zu einem anderen Datensatz, gilt dessen Fahrzeug, sonst das erste.
 */
export function adoptRecord(table: string, r: Loose, lookup: Lookup = () => undefined) {
  if (!r.vehicleId) {
    const known = parentsOf(table, r).map((p) => (p.table === 'vehicle' ? p.id : lookup(p.table, p.id)?.vehicleId))
    r.vehicleId = known.find(Boolean) ?? FIRST_VEHICLE
  }
  if (table === 'tasks' && !r.key) {
    const key = LEGACY_KEYS.get(r.id)
    if (key) r.key = key
  }
}

/** Ersatzfahrzeug, damit Einträge ohne vorhandenes Fahrzeug sichtbar und getrennt bleiben. */
export const placeholderVehicle = (id: string, now: string): Vehicle =>
  ({ id, createdAt: now, updatedAt: now, name: 'Wiederhergestelltes Fahrzeug', status: 'Archiviert' })

/** Ordnet alle Datensätze eines Backups zu, ohne etwas zu verwerfen. */
export function adoptData<T extends Record<string, object[]>>(data: T, now: string): T {
  const out = Object.fromEntries(Object.entries(data).map(([t, rows]) => [t, rows.map((r) => ({ ...r }))])) as Record<string, Loose[]>
  const index = new Map(Object.entries(out).map(([t, rows]) => [t, new Map(rows.map((r) => [r.id, r]))]))
  const owned = Object.keys(out).filter((t) => t !== 'vehicle' && t !== 'settings')
  // Erst die Datensätze, auf die andere verweisen.
  const order = ['wheelSets', 'modifications', ...owned.filter((t) => t !== 'wheelSets' && t !== 'modifications' && t !== 'attachments'), 'attachments']
  for (const table of order) out[table]?.forEach((r) => adoptRecord(table, r, (t, id) => index.get(t)?.get(id)))
  const vehicles = new Set((out.vehicle ?? []).map((v) => v.id))
  // Ohne jedes Fahrzeug entsteht beim Einspielen ohnehin das erste.
  if (!vehicles.size) vehicles.add(FIRST_VEHICLE)
  for (const id of new Set(owned.flatMap((t) => out[t].map((r) => r.vehicleId!)))) {
    if (!vehicles.has(id)) (out.vehicle ??= []).push(placeholderVehicle(id, now))
  }
  return out as unknown as T
}

export const isActive = (v: Pick<Vehicle, 'status'>) => !v.status || v.status === 'Aktiv'

export const vehicleLabel = (v: Pick<Vehicle, 'name' | 'make' | 'model'>) =>
  v.name || [v.make, v.model].filter(Boolean).join(' ') || 'Mein Fahrzeug'

export const sortVehicles = (vehicles: Vehicle[]) =>
  [...vehicles].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))

/** Das gewünschte Fahrzeug, sonst das zuletzt gewählte, sonst ein vorhandenes. */
export function pickVehicle(vehicles: Vehicle[], ...wanted: (string | undefined)[]) {
  const byId = (id?: string) => vehicles.find((v) => v.id === id)
  return wanted.map(byId).find(Boolean) ?? vehicles.find(isActive) ?? vehicles[0]
}

/** Beim Start gilt das Standardfahrzeug (solange es aktiv ist), sonst das zuletzt aktive. */
export function startVehicle(vehicles: Vehicle[], settings: { activeVehicleId?: string; defaultVehicleId?: string }) {
  const standard = vehicles.find((v) => v.id === settings.defaultVehicleId && isActive(v))
  return standard ?? pickVehicle(vehicles, settings.activeVehicleId)
}

/** Ein Fahrzeug bleibt immer übrig, und das letzte aktive wird nicht gelöscht. */
export function deleteBlocker(vehicles: Vehicle[], id: string) {
  const v = vehicles.find((x) => x.id === id)
  if (!v) return 'Dieses Fahrzeug ist nicht mehr vorhanden.'
  if (vehicles.length === 1) return 'Das einzige Fahrzeug lässt sich nicht löschen.'
  if (isActive(v) && !vehicles.some((x) => x.id !== id && isActive(x))) return 'Das letzte aktive Fahrzeug lässt sich nicht löschen.'
}

/** Bezeichnung als Teil eines Dateinamens. */
export const fileSlug = (name: string) => name.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'Fahrzeug'
