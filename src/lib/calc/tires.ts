import { addDays, daysBetween } from '../format'
import type { Settings, TireChange, TireMeasurement, WheelSet } from '../../types'

/** Gesetzliche Mindestprofiltiefe im Hauptprofil, § 36 Abs. 3 StVZO. */
export const LEGAL_TREAD = 1.6
/** Darunter ist eine Hochrechnung wegen der Messungenauigkeit nicht sinnvoll. */
const MIN_DISTANCE = 1000
const MIN_WEAR = 0.5

export interface WheelInterval {
  setId: string
  fromDate?: string
  fromKm?: number
  toDate?: string
  toKm?: number
  /** Noch montiert: Das Ende ist der aktuelle Fahrzeugstand. */
  open: boolean
  /** Fehlt, wenn sich die Strecke nicht sicher bestimmen lässt. */
  km?: number
  problem?: string
}

const isMount = (c: Pick<TireChange, 'action'>) => c.action !== 'Demontage'

/** Zeitliche Reihenfolge. Am selben Tag entscheidet der Kilometerstand. */
export const sortChanges = (changes: TireChange[]) => [...changes].sort((a, b) =>
  a.date.localeCompare(b.date) || (a.km !== undefined && b.km !== undefined ? a.km - b.km : 0) || a.createdAt.localeCompare(b.createdAt))

function measure(i: WheelInterval): WheelInterval {
  if (i.problem) return i
  if (i.fromKm === undefined || i.toKm === undefined) return { ...i, problem: 'Kilometerstand fehlt' }
  if (i.toKm < i.fromKm) return { ...i, problem: 'Kilometerstände widersprechen sich' }
  return { ...i, km: i.toKm - i.fromKm }
}

/** Alle Zeiträume, in denen ein Radsatz montiert war. Es ist immer höchstens einer aktiv. */
export function wheelIntervals(changes: TireChange[], sets: WheelSet[], currentKm?: number): WheelInterval[] {
  const result: WheelInterval[] = []
  const setOf = (id: string) => sets.find((s) => s.id === id)
  let active: TireChange | undefined
  const close = (date: string, km?: number) => {
    if (!active) return
    const s = setOf(active.wheelSetId)
    const gone = s?.soldDate !== undefined && s.soldDate <= date && s.soldKm !== undefined
    result.push(measure({ setId: active.wheelSetId, fromDate: active.date, fromKm: active.km, toDate: gone ? s!.soldDate : date, toKm: gone ? s!.soldKm : km, open: false }))
    active = undefined
  }
  sortChanges(changes).forEach((c, i) => {
    if (isMount(c)) {
      if (active?.wheelSetId === c.wheelSetId) return
      close(c.date, c.km)
      active = c
    } else if (active?.wheelSetId === c.wheelSetId) close(c.date, c.km)
    else if (i === 0) result.push({ setId: c.wheelSetId, toDate: c.date, toKm: c.km, open: false, problem: 'Montage nicht erfasst' })
  })
  if (active) {
    const { wheelSetId: setId, date: fromDate, km: fromKm } = active as TireChange
    const s = setOf(setId)
    const other = sets.find((x) => x.mounted && !x.soldDate && x.id !== setId)
    if (s?.soldDate) result.push(measure({ setId, fromDate, fromKm, toDate: s.soldDate, toKm: s.soldKm, open: false }))
    else if (other) result.push({ setId, fromDate, fromKm, open: false, problem: `Wechsel auf „${other.name}“ nicht erfasst` })
    else result.push(measure({ setId, fromDate, fromKm, toKm: currentKm, open: true }))
  }
  return result
}

export interface SetMileage {
  /** Gesichert gefahrene Kilometer inklusive Vorlaufleistung. Fehlt, wenn nichts bekannt ist. */
  km?: number
  /** Davon selbst gefahren, also ohne Vorlaufleistung. */
  ownKm?: number
  /** false: Es fehlen Kilometerstände, die Angabe ist nur eine Untergrenze. */
  complete: boolean
  intervals: WheelInterval[]
}

export function setMileage(set: WheelSet, all: WheelInterval[]): SetMileage {
  const intervals = all.filter((i) => i.setId === set.id)
  const known = intervals.filter((i) => i.km !== undefined)
  const ownKm = known.length ? known.reduce((a, i) => a + i.km!, 0) : undefined
  return {
    ownKm,
    km: ownKm === undefined ? set.initialKm : ownKm + (set.initialKm ?? 0),
    complete: intervals.length > 0 ? known.length === intervals.length : !set.mounted && set.initialKm !== undefined,
    intervals,
  }
}

/** Selbst gefahrene Strecke eines Radsatzes, als das Fahrzeug bei `km` stand. */
export function ownKmAt(intervals: WheelInterval[], km: number): number | undefined {
  let sum = 0
  for (const i of intervals) {
    if (i.fromKm !== undefined && i.fromKm >= km) continue
    if (i.km === undefined) return
    sum += Math.min(km, i.toKm!) - i.fromKm!
  }
  return sum
}

/** Zuletzt montierter Radsatz laut Wechseln. */
export function mountedByChanges(changes: TireChange[], sets: WheelSet[]): string | undefined {
  const last = sortChanges(changes).at(-1)
  if (!last || !isMount(last)) return
  return sets.find((s) => s.id === last.wheelSetId)?.soldDate ? undefined : last.wheelSetId
}

/** Prüft einen Wechsel gegen seine Nachbarn. Liefert einen Hinweis, wenn er nicht dazu passt. */
export function changeProblem(change: TireChange, changes: TireChange[], sets: WheelSet[]): string | undefined {
  const line = sortChanges([...changes.filter((c) => c.id !== change.id), change])
  const at = line.indexOf(change)
  const before = line.slice(0, at)
  const after = line.slice(at + 1)
  const prevKm = before.findLast((c) => c.km !== undefined)
  const nextKm = after.find((c) => c.km !== undefined)
  const de = (c: TireChange) => `${c.km!.toLocaleString('de-DE')} km am ${c.date.split('-').reverse().join('.')}`
  if (change.km !== undefined) {
    if (prevKm && prevKm.km! > change.km) return `Der Kilometerstand liegt unter dem früheren Wechsel (${de(prevKm)}).`
    if (nextKm && nextKm.km! < change.km) return `Der Kilometerstand liegt über dem späteren Wechsel (${de(nextKm)}).`
  }
  const set = sets.find((s) => s.id === change.wheelSetId)
  if (set?.soldDate && set.soldDate < change.date) return 'Dieser Radsatz war zu diesem Datum nicht mehr vorhanden.'
  const prev = before.at(-1)
  const next = after[0]
  if (!isMount(change) && prev && !(isMount(prev) && prev.wheelSetId === change.wheelSetId)) return 'Dieser Radsatz war zu diesem Zeitpunkt nicht montiert.'
  if (next && !isMount(next) && !(isMount(change) && next.wheelSetId === change.wheelSetId)) return 'Der Eintrag überschneidet sich mit der nächsten Demontage.'
}

// --- Profil und Verschleiß ---

export const WHEELS = ['fl', 'fr', 'rl', 'rr'] as const
type Wheel = (typeof WHEELS)[number]
export const WHEEL_LABEL: Record<Wheel, string> = { fl: 'vorne links', fr: 'vorne rechts', rl: 'hinten links', rr: 'hinten rechts' }
export const ZONES = [['I', 'innen'], ['M', 'Mitte'], ['O', 'außen']] as const

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
const isNum = (v: number | undefined): v is number => v !== undefined

const zones = (m: TireMeasurement, w: Wheel) => ZONES.map(([z]) => m[`${w}${z}`]).filter(isNum)
/** Ein Wert je Reifen: Mittel der Einzelmessungen, sonst die einfache Angabe. */
export function wheelTread(m: TireMeasurement, w: Wheel) {
  const z = zones(m, w)
  return z.length ? mean(z) : m[w]
}

export function treadStats(m: TireMeasurement) {
  const perWheel = WHEELS.map((w) => wheelTread(m, w)).filter(isNum)
  if (!perWheel.length) return
  return { avg: mean(perWheel), min: Math.min(...perWheel, ...WHEELS.flatMap((w) => zones(m, w))) }
}

export interface TreadPoint {
  date?: string
  /** Selbst gefahrene Strecke des Radsatzes. Fehlt, wenn sie nicht bestimmbar ist. */
  at?: number
  avg: number
  min: number
  wheels: Partial<Record<Wheel, number>>
}

export interface Wear {
  latest?: TreadPoint
  points: TreadPoint[]
  /** Durchschnittlicher Verschleiß in mm je 1.000 km. */
  per1000?: number
  /** Verschleiß zwischen aufeinanderfolgenden Messungen. */
  steps: { at: number; rate: number }[]
  /** Geschätzte Strecke, bis der erste Reifen die Grenze erreicht. */
  remainingKm?: number
  /** Warum es keine Schätzung gibt. */
  reason?: string
}

export function wear(set: WheelSet, measurements: TireMeasurement[], mileage: SetMileage, limit: number): Wear {
  const points: TreadPoint[] = measurements
    .filter((m) => m.wheelSetId === set.id)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.km ?? 0) - (b.km ?? 0))
    .flatMap((m) => {
      const s = treadStats(m)
      if (!s) return []
      const at = m.km === undefined || !mileage.intervals.length ? undefined : ownKmAt(mileage.intervals, m.km)
      return [{ date: m.date, at, ...s, wheels: Object.fromEntries(WHEELS.map((w) => [w, wheelTread(m, w)])) }]
    })
  const latest = points.at(-1)
  if (set.initialTread !== undefined) {
    const t = set.initialTread
    points.unshift({ date: set.boughtDate, at: mileage.intervals.length ? 0 : undefined, avg: t, min: t, wheels: { fl: t, fr: t, rl: t, rr: t } })
  }

  // Nimmt das Profil deutlich zu, wurden vermutlich neue Reifen aufgezogen: ab dort neu rechnen.
  let used: (TreadPoint & { at: number })[] = []
  const steps: Wear['steps'] = []
  for (const p of points) {
    if (p.at === undefined) continue
    const point = { ...p, at: p.at }
    const prev = used.at(-1)
    if (prev && p.avg > prev.avg + 0.3) used = []
    else if (prev && point.at - prev.at >= MIN_DISTANCE) steps.push({ at: point.at, rate: Math.max(0, (prev.avg - p.avg) / (point.at - prev.at) * 1000) })
    used.push(point)
  }

  const base: Wear = { latest, points, steps }
  const first = used[0]
  const last = used.at(-1)
  if (!latest) return { ...base, reason: 'Noch keine Profilmessung erfasst.' }
  if (used.length < 2 || !first || !last) return { ...base, reason: 'Dafür sind zwei Messungen mit Kilometerstand oder die Anfangsprofiltiefe und lückenlose Wechsel nötig.' }
  const distance = last.at - first.at
  if (distance < MIN_DISTANCE || first.avg - last.avg < MIN_WEAR) return { ...base, reason: 'Strecke oder Abnutzung zwischen den Messungen ist noch zu gering.' }
  const per1000 = (first.avg - last.avg) / distance * 1000
  if (latest.date !== last.date || mileage.ownKm === undefined || !mileage.complete) return { ...base, per1000, reason: 'Der letzten Messung fehlt ein eindeutiger Kilometerstand.' }
  const perWheel = WHEELS.flatMap((w) => {
    const a = first.wheels[w]
    const b = last.wheels[w]
    return a === undefined || b === undefined || a <= b ? [] : [(b - limit) / ((a - b) / distance)]
  })
  if (!perWheel.length) return { ...base, per1000, reason: 'Die Messungen betreffen unterschiedliche Reifen.' }
  const since = mileage.ownKm - last.at
  return { ...base, per1000, remainingKm: last.min <= limit ? 0 : Math.max(0, Math.round((Math.min(...perWheel) - since) / 100) * 100) }
}

/** Persönliche Warnschwelle je Saison. Gesetzlich gilt ganzjährig LEGAL_TREAD. */
export const treadLimit = (set: WheelSet, s: Pick<Settings, 'treadSummer' | 'treadWinter'>) =>
  Math.max(LEGAL_TREAD, set.season === 'Winter' || set.season === 'Ganzjahr' ? s.treadWinter ?? 4 : s.treadSummer ?? 3)

/** Kaufpreis abzüglich Verkaufserlös je selbst gefahrenem Kilometer. */
export function costPerKm(set: WheelSet, m: SetMileage) {
  if (set.price === undefined || !m.complete || !m.ownKm) return
  return (set.price - (set.soldPrice ?? 0)) / m.ownKm
}

/** Alter in Jahren aus der DOT-Angabe (Kalenderwoche + Jahr, z. B. 1230 = Woche 12/2030). */
export function dotYears(dot: string | undefined, today: string) {
  const m = dot?.match(/(\d{2})(\d{2})$/)
  if (!m || +m[1] < 1 || +m[1] > 53) return
  const made = addDays(`20${m[2]}-01-01`, (+m[1] - 1) * 7)
  const years = daysBetween(made, today) / 365.25
  return years < 0 ? undefined : years
}

export type WheelStatus = 'Montiert' | 'Eingelagert' | 'Verkauft' | 'Entsorgt'
export const wheelStatus = (s: WheelSet): WheelStatus => (s.soldDate ? (s.disposed ? 'Entsorgt' : 'Verkauft') : s.mounted ? 'Montiert' : 'Eingelagert')
