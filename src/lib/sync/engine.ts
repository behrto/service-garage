/**
 * Reine Abgleichlogik, ohne Datenbank und Netz. Grundsatz: Nichts wird still verworfen.
 * Was sich nicht sicher zusammenführen lässt, bleibt in beiden Fassungen erhalten.
 */
import { defaultSettings, defaultTasks, defaultVehicle } from '../../data/defaults'
import { mountedByChanges } from '../calc/tires'
import { linkIdsOf } from '../calc/attachments'
import { FIRST_VEHICLE, ownerOf } from '../calc/vehicles'
import type { FileLink, TireChange, Vehicle, WheelSet } from '../../types'

/** Versionsvektor: je Gerät ein Zähler. */
export type VV = Record<string, number>
export type Rec = { id: string; [key: string]: unknown }
/** `tabelle/id` */
export type Key = string

export interface Version {
  vv: VV
  /** `null` ist der Löschvermerk für endgültig Gelöschtes. */
  data: Rec | null
  by?: string
  at?: string
}
/** Zuletzt abgeglichener Stand eines Datensatzes samt früheren Ständen für die Zusammenführung. */
export interface Tracked extends Version {
  key: Key
  history: Version[]
  /** Von der App selbst endgültig gelöscht (kein Datenverlust). */
  gone?: boolean
}
export interface Conflict {
  key: Key
  /** Die anderen Fassungen; lokal gilt bis zur Entscheidung die eigene. */
  others: Version[]
  /** Ein gelöschtes Fahrzeug wurde wiederhergestellt, weil es noch neue Einträge hat. */
  revived?: boolean
}
export interface State {
  device: string
  /** Die Datensätze, wie sie in der Datenbank stehen. */
  local: Map<Key, Rec>
  tracked: Map<Key, Tracked>
  conflicts: Map<Key, Conflict>
}
export interface Result {
  tracked: Map<Key, Tracked>
  conflicts: Map<Key, Conflict>
  /** Änderungen an den Datentabellen; `null` entfernt den Datensatz. */
  writes: Map<Key, Rec | null>
}

const HISTORY = 8
/** Gerätebezogen, nie abgeglichen. */
const LOCAL_SETTINGS = ['activeVehicleId', 'lastBackup', 'setupDone']
const SETS: Record<string, string[]> = { attachments: ['links'], modifications: ['linkedIds'], settings: ['hiddenTiles'] }

export const keyOf = (table: string, id: string): Key => `${table}/${id}`
export const tableOf = (key: Key) => key.slice(0, key.indexOf('/'))
export const idOf = (key: Key) => key.slice(key.indexOf('/') + 1)

/** JSON mit sortierten Schlüsseln; `undefined` entfällt. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** Der abzugleichende Teil eines Datensatzes. */
export function normalize(table: string, record: Rec): Rec {
  const out: Rec = { ...record }
  if (table === 'settings') for (const k of LOCAL_SETTINGS) delete out[k]
  if (table === 'attachments') for (const k of ['linkIds', 'entryId', 'dataUrl', 'missing']) delete out[k]
  return out
}

/** Ergänzt beim Schreiben wieder, was nur lokal existiert. */
export function denormalize(table: string, data: Rec, local: Rec | undefined): Rec {
  const out: Rec = { ...data }
  if (table === 'settings') {
    for (const k of LOCAL_SETTINGS) if (local?.[k] !== undefined) out[k] = local[k]
    out.setupDone ??= true
  }
  if (table === 'attachments') {
    out.links ??= []
    out.linkIds = linkIdsOf(out.links as FileLink[])
  }
  return out
}

/** Inhalt ohne Zeitstempel: Nur daran entscheidet sich, ob etwas geändert wurde. */
export function content(table: string, data: Rec | null): string {
  if (!data) return 'null'
  const out: Record<string, unknown> = { ...normalize(table, data) }
  delete out.createdAt
  delete out.updatedAt
  if (out.deletedAt) out.deletedAt = true
  for (const k of SETS[table] ?? []) {
    const list = out[k]
    if (Array.isArray(list)) out[k] = list.length ? list.map(stable).sort() : undefined
  }
  return stable(out)
}
export const sameContent = (table: string, a: Rec | null, b: Rec | null) => content(table, a) === content(table, b)

export const covers = (a: VV, b: VV) => Object.entries(b).every(([k, n]) => (a[k] ?? 0) >= n)
export const maxVV = (...list: VV[]) => {
  const out: VV = {}
  for (const vv of list) for (const [k, n] of Object.entries(vv)) out[k] = Math.max(out[k] ?? 0, n)
  return out
}
const inc = (vv: VV, device: string): VV => ({ ...vv, [device]: (vv[device] ?? 0) + 1 })
const weight = (vv: VV) => Object.values(vv).reduce((a, b) => a + b, 0)

/** Unveränderter Startwert, wie ihn jedes neue Gerät anlegt. */
export function isPristine(table: string, data: Rec | null): boolean {
  if (!data) return false
  const original = table === 'vehicle' ? (data.id === FIRST_VEHICLE ? defaultVehicle() : undefined)
    : table === 'settings' ? defaultSettings()
      : table === 'tasks' ? defaultTasks(ownerOf(data as { vehicleId?: string })).find((t) => t.id === data.id) : undefined
  return Boolean(original) && sameContent(table, data, original as unknown as Rec)
}
/** Nie bewusst geändert: Startwert mit der ersten Version. */
const untouched = (table: string, v: Version) => Object.values(v.vv).join() === '1' && isPristine(table, v.data)

/** Ein Gerät ohne eigene Eingaben; Einstellungen zählen dabei nicht. */
export const isFresh = (local: Map<Key, Rec>) => [...local].every(([k, r]) => tableOf(k) === 'settings' || isPristine(tableOf(k), r))

const remember = (t: Tracked): Version[] => [{ vv: t.vv, data: t.data, by: t.by, at: t.at }, ...t.history].slice(0, HISTORY)

/** Erkennt lokale Änderungen durch Vergleich mit dem zuletzt abgeglichenen Stand. */
export function stamp(state: State, now: string): Map<Key, Tracked> {
  const out = new Map<Key, Tracked>()
  for (const key of new Set([...state.tracked.keys(), ...state.local.keys()])) {
    const table = tableOf(key)
    const raw = state.local.get(key)
    const data = raw ? normalize(table, raw) : null
    const old = state.tracked.get(key)
    const at = (data?.updatedAt as string | undefined) ?? now
    if (!old) out.set(key, { key, vv: { [state.device]: 1 }, data, history: [], by: state.device, at })
    else if (!sameContent(table, data, old.data)) out.set(key, { key, vv: inc(old.vv, state.device), data, history: remember(old), by: state.device, at })
    else out.set(key, old)
  }
  return out
}

export const pendingCount = (state: State) => {
  let n = 0
  for (const key of new Set([...state.tracked.keys(), ...state.local.keys()])) {
    const raw = state.local.get(key)
    const old = state.tracked.get(key)
    if (old ? !sameContent(tableOf(key), raw ?? null, old.data) : raw) n++
  }
  return n
}

// --- Dreiwege-Zusammenführung ---

const same = (a: unknown, b: unknown) => stable(a) === stable(b)

function mergeSet(base: unknown, a: unknown, b: unknown) {
  const map = (list: unknown) => new Map((Array.isArray(list) ? list : []).map((x) => [stable(x), x]))
  const [o, x, y] = [map(base), map(a), map(b)]
  const keys = [...new Set([...o.keys(), ...x.keys(), ...y.keys()])].sort()
  // Vorhandenes bleibt, wenn es keine Seite entfernt hat; Neues kommt dazu.
  return keys.filter((k) => (o.has(k) ? x.has(k) && y.has(k) : true)).map((k) => x.get(k) ?? y.get(k))
}

type KmLog = { date: string; km: number }[]

/**
 * Kilometerstände steigen durch neue Einträge auf beiden Geräten. Sind beide gestiegen,
 * gilt der höhere, und der Verlauf wird vereinigt. Eine Korrektur nach unten bleibt ein Konflikt.
 */
function mergeKm(base: Rec, a: Rec, b: Rec): [Rec, Rec] {
  const [o, x, y] = [base, a, b] as unknown as Vehicle[]
  const out: [Rec, Rec] = [{ ...a }, { ...b }]
  const rose = (v: Vehicle) => v.currentKm !== undefined && v.currentKm >= (o.currentKm ?? 0)
  if (rose(x) && rose(y) && (!same(x.currentKm, y.currentKm) || !same(x.kmDate, y.kmDate))) {
    const win = x.currentKm! > y.currentKm! || (x.currentKm === y.currentKm && (x.kmDate ?? '') >= (y.kmDate ?? '')) ? a : b
    for (const r of out) Object.assign(r, { currentKm: win.currentKm, kmDate: win.kmDate })
  }
  if (!same(x.kmLog, o.kmLog) && !same(y.kmLog, o.kmLog)) {
    const days = new Map<string, number>()
    for (const e of [...(x.kmLog ?? []), ...(y.kmLog ?? [])] as KmLog) days.set(e.date, Math.max(e.km, days.get(e.date) ?? 0))
    const log = [...days].map(([date, km]) => ({ date, km })).sort((p, q) => p.date.localeCompare(q.date))
    for (const r of out) r.kmLog = log
  }
  return out
}

/** `undefined`: lässt sich nicht sicher zusammenführen. */
export function merge3(table: string, base: Rec | null, a: Rec | null, b: Rec | null): Rec | undefined {
  if (!base || !a || !b) return
  // Löschen gegen Ändern ist immer ein Konflikt.
  if (Boolean(a.deletedAt) !== Boolean(b.deletedAt)) {
    const other = Boolean(a.deletedAt) !== Boolean(base.deletedAt) ? b : a
    if (!sameContent(table, other, base)) return
  }
  const [x, y] = table === 'vehicle' ? mergeKm(base, a, b) : [a, b]
  const out: Record<string, unknown> = {}
  for (const k of new Set([...Object.keys(base), ...Object.keys(x), ...Object.keys(y)])) {
    if (k === 'createdAt' || k === 'updatedAt') continue
    if (same(x[k], y[k])) out[k] = x[k]
    else if (k === 'deletedAt' && x[k] && y[k]) out[k] = [x[k], y[k]].sort()[0]
    else if (SETS[table]?.includes(k)) out[k] = mergeSet(base[k], x[k], y[k])
    else if (same(x[k], base[k])) out[k] = y[k]
    else if (same(y[k], base[k])) out[k] = x[k]
    else return
    if (out[k] === undefined) delete out[k]
  }
  const times = (k: string) => [a[k], b[k]].filter((v): v is string => typeof v === 'string').sort()
  if (times('createdAt').length) out.createdAt = times('createdAt')[0]
  if (times('updatedAt').length) out.updatedAt = times('updatedAt').at(-1)
  return out as Rec
}

// --- Abgleich ---

interface Head extends Version { mine: boolean }

const newer = (a: Version, b: Version) => (b.at ?? '').localeCompare(a.at ?? '') || stable(b.data).localeCompare(stable(a.data))

/** Streicht Fassungen, die in einer anderen bereits enthalten sind, und fasst gleiche zusammen. */
function reduce(table: string, heads: Head[]): Head[] {
  const out: Head[] = []
  for (const h of heads) {
    if (heads.some((o) => o !== h && covers(o.vv, h.vv) && !covers(h.vv, o.vv))) continue
    const twin = out.find((o) => sameContent(table, o.data, h.data))
    if (twin) {
      twin.vv = maxVV(twin.vv, h.vv)
      twin.mine ||= h.mine
    } else out.push({ ...h })
  }
  return out.length < heads.length ? reduce(table, out) : out
}

function settle(table: string, candidates: Head[], history: Version[]) {
  // Startwerte eines neuen Geräts verlieren immer, ohne Konflikt.
  const chosen = candidates.filter((c) => !untouched(table, c))
  const floor = maxVV(...candidates.map((c) => c.vv))
  let heads = reduce(table, chosen.length ? chosen : candidates)
  const defaultsOnly = chosen.length !== candidates.length
  merging: for (;;) {
    for (let i = 0; i < heads.length; i++) {
      for (let j = i + 1; j < heads.length; j++) {
        const [a, b] = [heads[i], heads[j]]
        // Nur ein Stand, den beide nachweislich kannten, taugt als gemeinsame Basis.
        const older = (h: Version, head: Version) => covers(head.vv, h.vv) && !covers(h.vv, head.vv)
        const base = history.filter((h) => older(h, a) && older(h, b)).sort((p, q) => weight(q.vv) - weight(p.vv))[0]
        const data = base && merge3(table, base.data, a.data, b.data)
        if (!data) continue
        const later = newer(a, b) <= 0 ? a : b
        heads = reduce(table, [{ vv: maxVV(a.vv, b.vv), data, mine: a.mine || b.mine, by: later.by, at: later.at }, ...heads.filter((h) => h !== a && h !== b)])
        continue merging
      }
    }
    break
  }
  heads.sort((a, b) => Number(b.mine) - Number(a.mine) || newer(a, b))
  const [winner, ...others] = heads
  if (defaultsOnly && !others.length) winner.vv = maxVV(winner.vv, floor)
  return { winner, others: others.map(({ mine: _mine, ...v }) => v) }
}

const plain = ({ vv, data, by, at }: Version): Version => ({ vv, data, by, at })

export interface Options {
  now: string
  /** `device`: Dieser Stand gewinnt. `cloud`: Die anderen Stände ersetzen diesen. */
  override?: 'device' | 'cloud'
}

export function reconcile(state: State, remotes: Map<Key, Version>[], { now, override }: Options): Result {
  const tracked = override === 'cloud' ? new Map<Key, Tracked>() : stamp(state, now)
  const conflicts = new Map<Key, Conflict>()
  const candidates = new Map<Key, Head[]>()
  const winners = new Map<Key, Tracked>()
  const keys = new Set([...tracked.keys(), ...remotes.flatMap((r) => [...r.keys()])])

  for (const key of keys) {
    const table = tableOf(key)
    const mine = tracked.get(key)
    const old = override === 'cloud' ? undefined : state.conflicts.get(key)
    const heads: Head[] = [
      ...(mine ? [{ ...plain(mine), mine: true }] : []),
      ...remotes.flatMap((r) => r.get(key) ?? []).map((v) => ({ ...v, mine: false })),
      ...(old?.others ?? []).map((v) => ({ ...v, mine: false })),
    ]
    candidates.set(key, heads)
    const history = mine ? [plain(mine), ...mine.history] : []
    let next: Version
    if (override === 'device') {
      const data = mine?.data ?? null
      const all = maxVV(...heads.map((h) => h.vv))
      next = heads.every((h) => sameContent(table, h.data, data)) ? { vv: all, data, by: mine?.by, at: mine?.at } : { vv: inc(all, state.device), data, by: state.device, at: now }
    } else {
      const { winner, others } = settle(table, heads, history)
      next = plain(winner)
      if (others.length) conflicts.set(key, { key, others })
      if (old?.revived) conflicts.set(key, { ...conflicts.get(key), key, others, revived: true })
    }
    const changed = mine && stable([mine.vv, mine.data]) !== stable([next.vv, next.data])
    winners.set(key, { key, ...next, history: changed ? remember(mine) : mine?.history ?? [], ...(mine?.gone && !next.data ? { gone: true } : {}) })
  }

  if (override !== 'device') reviveVehicles(state.device, winners, candidates, conflicts, now)
  if (remotes.length) repairReferences(state, winners, conflicts, now)

  const writes = new Map<Key, Rec | null>()
  for (const key of new Set([...winners.keys(), ...state.local.keys()])) {
    const table = tableOf(key)
    const raw = state.local.get(key)
    const data = winners.get(key)?.data ?? null
    // Die Einstellungen werden nie entfernt.
    if (sameContent(table, raw ?? null, data) || (table === 'settings' && !data)) continue
    writes.set(key, data ? denormalize(table, data, raw) : null)
  }
  return { tracked: winners, conflicts, writes }
}

const alive = (data: Rec | null): data is Rec => Boolean(data) && !data!.deletedAt
const ownerFrom = (versions: Version[]) => {
  const record = versions.find((v) => v.data)?.data as { vehicleId?: string } | undefined
  return record && ownerOf(record)
}

/**
 * Ein endgültig gelöschtes Fahrzeug, zu dem es noch unbekannte oder geänderte Einträge gibt,
 * wird samt Daten wiederhergestellt und zur Entscheidung vorgelegt.
 */
function reviveVehicles(device: string, winners: Map<Key, Tracked>, candidates: Map<Key, Head[]>, conflicts: Map<Key, Conflict>, now: string) {
  const vehicles = [...winners.keys()].filter((k) => tableOf(k) === 'vehicle')
  const noneLeft = !vehicles.some((k) => winners.get(k)!.data)
  const versions = (key: Key) => [...(candidates.get(key) ?? []), winners.get(key)!, ...winners.get(key)!.history]
  for (const key of vehicles) {
    const id = idOf(key)
    const owned = [...winners.keys()].filter((k) => tableOf(k) !== 'vehicle' && tableOf(k) !== 'settings' && ownerFrom(versions(k)) === id)
    const deleted = !winners.get(key)!.data
    const disputed = conflicts.get(key)?.others.some((o) => !o.data) || (deleted && conflicts.has(key))
    const survivors = deleted && owned.some((k) => (alive(winners.get(k)!.data) && !untouched(tableOf(k), winners.get(k)!)) || conflicts.get(k)?.others.some((o) => alive(o.data)))
    if (!disputed && !survivors && !(deleted && noneLeft)) continue
    let revived = false
    for (const k of [key, ...owned]) {
      const current = winners.get(k)!
      const lost = !current.data || conflicts.get(k)?.others.some((o) => !o.data)
      if (!lost) continue
      const source = current.data ? current : versions(k).filter((v) => v.data).sort((a, b) => weight(b.vv) - weight(a.vv) || newer(a, b))[0]
      if (!source) continue
      const vv = inc(maxVV(...versions(k).map((v) => v.vv)), device)
      winners.set(k, { key: k, vv, data: source.data, by: source.by, at: now, history: remember(current) })
      conflicts.delete(k)
      revived = true
    }
    if (revived && winners.get(key)!.data) conflicts.set(key, { key, others: [], revived: true })
  }
}

/** Hält Verweise nach der Übernahme stimmig. */
function repairReferences(state: State, winners: Map<Key, Tracked>, conflicts: Map<Key, Conflict>, now: string) {
  const change = (key: Key, data: Rec) => {
    const old = winners.get(key)!
    winners.set(key, { key, vv: inc(old.vv, state.device), data: { ...data, updatedAt: now }, by: state.device, at: now, history: remember(old) })
  }
  const removed = (key: Key) => {
    const w = winners.get(key)
    return Boolean(w) && !alive(w!.data) && !conflicts.has(key)
  }
  for (const [key, w] of [...winners]) {
    if (tableOf(key) !== 'attachments' || !w.data || conflicts.has(key)) continue
    const links = (w.data.links ?? []) as FileLink[]
    const valid = links.filter((l) => !removed(keyOf(l.table, l.id)))
    if (valid.length < links.length) change(key, { ...w.data, links: valid })
  }
  // „Montiert“ folgt dem letzten Wechsel, wenn Wechsel dazugekommen oder weggefallen sind.
  const records = (table: string, vehicle: string) =>
    [...winners.values()].filter((w) => tableOf(w.key) === table && alive(w.data) && ownerOf(w.data as { vehicleId?: string }) === vehicle).map((w) => w.data)
  const touched = new Set<string>()
  for (const [key, w] of winners) {
    if (tableOf(key) !== 'tireChanges') continue
    const raw = state.local.get(key)
    if (sameContent('tireChanges', raw ?? null, w.data)) continue
    touched.add(ownerOf((w.data ?? raw) as { vehicleId?: string }))
  }
  for (const vehicle of touched) {
    const changes = records('tireChanges', vehicle) as unknown as TireChange[]
    if (!changes.length) continue
    const sets = records('wheelSets', vehicle) as unknown as WheelSet[]
    const mounted = mountedByChanges(changes, sets)
    for (const set of sets) {
      const key = keyOf('wheelSets', set.id)
      if (!conflicts.has(key) && Boolean(set.mounted) !== (set.id === mounted)) change(key, { ...(set as unknown as Rec), mounted: set.id === mounted })
    }
  }
}

// --- Schutz vor Massenlöschung ---

const many = (n: number, of: number) => n >= 20 || (n >= 5 && n >= of * 0.1)

/**
 * Datensätze, die ohne Zutun der App fehlen oder auf einen älteren Stand zurückgefallen sind,
 * etwa nach Datenverlust im Browser oder einem Import in einem alten Tab.
 */
export function looksDamaged(state: State) {
  let odd = 0
  for (const t of state.tracked.values()) {
    if (!t.data) continue
    const raw = state.local.get(t.key)
    if (!raw) odd += t.gone ? 0 : 1
    else if (String(raw.updatedAt ?? '') < String(t.data.updatedAt ?? '') && !sameContent(tableOf(t.key), raw, t.data)) odd++
  }
  return many(odd, state.tracked.size)
}

export interface Summary { added: number; changed: number; removed: number; conflicts: number }

export function summarize(state: State, result: Result): Summary {
  const out: Summary = { added: 0, changed: 0, removed: 0, conflicts: result.conflicts.size }
  for (const [key, next] of result.writes) {
    const before = state.local.get(key)
    if (alive(before ?? null) && !alive(next)) out.removed++
    else if (!before && alive(next)) out.added++
    else if (alive(next)) out.changed++
  }
  return out
}

export const removesMuch = (state: State, result: Result) => many(summarize(state, result).removed, state.local.size) && summarize(state, result).removed >= 10

// --- Konflikte entscheiden ---

export type Choice = { keep: 'mine' } | { keep: 'other'; index: number } | { keep: 'both'; index: number; newId: string }

/** Tabellen, bei denen „beide behalten“ sinnvoll ist. */
export const canKeepBoth = (key: Key, mine: Rec | null, other: Rec | null) =>
  !['vehicle', 'settings'].includes(tableOf(key)) && alive(mine) && alive(other)

export function resolve(state: State, key: Key, choice: Choice, now: string): Result {
  const tracked = stamp(state, now)
  const conflicts = new Map(state.conflicts)
  const writes = new Map<Key, Rec | null>()
  const conflict = conflicts.get(key)
  const mine = tracked.get(key)
  if (!conflict || !mine) return { tracked, conflicts, writes }
  const table = tableOf(key)
  const data = choice.keep === 'other' ? conflict.others[choice.index]?.data ?? null : mine.data
  const vv = inc(maxVV(mine.vv, ...conflict.others.map((o) => o.vv)), state.device)
  tracked.set(key, { key, vv, data, by: state.device, at: now, history: remember(mine), ...(data ? {} : { gone: true }) })
  conflicts.delete(key)
  const raw = state.local.get(key)
  if (!sameContent(table, raw ?? null, data)) writes.set(key, data ? denormalize(table, data, raw) : null)
  if (choice.keep === 'both') {
    const other = conflict.others[choice.index]?.data
    if (canKeepBoth(key, mine.data, other ?? null)) {
      const copy = { ...other!, id: choice.newId }
      delete (copy as Record<string, unknown>).key
      delete (copy as Record<string, unknown>).sourceId
      writes.set(keyOf(table, choice.newId), denormalize(table, copy, undefined))
    }
  }
  return { tracked, conflicts, writes }
}

// --- Zwei verschiedene Autos unter derselben ID ---

export interface Car { id: string; name: string; entries: number; record?: Rec }

export function cars(records: Map<Key, Rec>, label: (v: Vehicle) => string): Car[] {
  const owned = [...records].filter(([k, r]) => !['vehicle', 'settings'].includes(tableOf(k)) && !r.deletedAt && !isPristine(tableOf(k), r))
  return [...records].filter(([k]) => tableOf(k) === 'vehicle').map(([, v]) => ({
    id: v.id,
    name: label(v as unknown as Vehicle),
    entries: owned.filter(([, r]) => ownerOf(r as { vehicleId?: string }) === v.id).length,
    record: v,
  }))
}

const IDENTITY = ['vin', 'plate', 'make', 'model', 'modelYear', 'firstRegistration']

/**
 * Beide Seiten haben unabhängig voneinander das erste Fahrzeug gefüllt: `different`, wenn sich
 * Kennzeichnendes widerspricht, `same` bei gleicher FIN oder gleichem Kennzeichen, sonst `unknown`.
 */
export function vehicleClash(state: State, remotes: Map<Key, Version>[]): 'different' | 'same' | 'unknown' | undefined {
  const key = keyOf('vehicle', FIRST_VEHICLE)
  const mine = state.local.get(key)
  const versions = remotes.flatMap((r) => r.get(key) ?? [])
  const theirs = versions.find((v) => v.data && !untouched('vehicle', v))?.data
  const deleted = versions.some((v) => !v.data)
  const used = [...state.local].some(([k, r]) => tableOf(k) !== 'settings' && ownerOf(k === key ? { vehicleId: FIRST_VEHICLE } : r as { vehicleId?: string }) === FIRST_VEHICLE && !isPristine(tableOf(k), r))
  const known = state.tracked.get(key)?.vv
  if (!mine || !used || (!theirs && !deleted)) return
  // Eine gemeinsame Vorgeschichte heißt: dasselbe Fahrzeug.
  if (known && versions.some((v) => Object.keys(known).some((d) => v.vv[d]))) return
  if (!theirs) return 'different'
  const norm = (v: unknown) => String(v ?? '').replace(/[\s-]/g, '').toLocaleLowerCase('de-DE')
  const both = IDENTITY.filter((k) => norm(mine[k]) && norm(theirs[k]))
  if (both.some((k) => norm(mine[k]) !== norm(theirs[k]))) return 'different'
  if (both.includes('vin') || both.includes('plate')) return 'same'
  return 'unknown'
}
