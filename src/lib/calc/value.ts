/**
 * Wertentwicklung aus eigenen Angaben. Die App kennt keine Marktpreise und nimmt keine Prozentsätze an.
 * Alle Kennzahlen gelten für denselben Zeitraum vom Kauf bis zur letzten Bewertung bzw. zum Verkauf.
 */
import { addDays, addMonths, daysBetween } from '../format'
import { collectCosts, type CostItem, type CostSources } from './costs'
import { incompleteCosts, linkedRecords, modDate } from './modifications'
import type { Valuation, Vehicle } from '../../types'

export interface ValuePoint {
  date: string
  value: number
  km?: number
}

/** Eine Kennzahl oder der Grund, warum es sie nicht gibt. */
export type Figure = { value: number; reason?: undefined } | { value?: undefined; reason: string }

const cents = (n: number) => Math.round(n * 100)
const euro = (c: number) => c / 100
const total = (items: CostItem[]) => euro(items.reduce((a, i) => a + cents(i.amount), 0))
const no = (reason: string): Figure => ({ reason })

export function valuationProblem(v: Partial<Valuation>) {
  if (!v.date || !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) return 'Bitte das Datum der Bewertung angeben.'
  const amounts = [v.market, v.dealer, v.private]
  if (amounts.every((a) => a === undefined)) return 'Bitte mindestens einen Wert angeben: Marktwert, Händlerankauf oder Privatverkauf.'
  if ([...amounts, v.km].some((a) => a !== undefined && !(Number.isFinite(a) && a >= 0))) return 'Beträge und Kilometerstand dürfen nicht negativ sein.'
}

const PERCENT = ['valueBest', 'valueReal', 'valueWorst'] as const
const validYears = (n: number) => Number.isInteger(n) && n >= 1 && n <= 10

/** Prüft nur geänderte Angaben, damit Vorhandenes nie das Speichern des Fahrzeugs blockiert. */
export function scenarioProblem(next: Partial<Vehicle>, old?: Partial<Vehicle>) {
  const changed = (k: keyof Vehicle) => next[k] !== undefined && next[k] !== old?.[k]
  if (PERCENT.some((k) => changed(k) && !(next[k]! >= -100 && next[k]! <= 100))) return 'Die jährliche Änderung muss zwischen −100 und 100 % liegen.'
  if (changed('valueYears') && !validYears(next.valueYears!)) return 'Der Zeitraum muss zwischen 1 und 10 ganzen Jahren liegen.'
}

/** Warum eine Bewertung nicht zählt; ohne Grund zählt sie. */
export function ignoredReason(v: Valuation, vehicle: Vehicle, today: string) {
  if (v.date > today) return 'liegt in der Zukunft'
  if (vehicle.purchaseDate && v.date < vehicle.purchaseDate) return 'liegt vor dem Kauf'
  if (vehicle.status === 'Verkauft' && vehicle.soldDate && v.date > vehicle.soldDate) return 'liegt nach dem Verkauf'
}

/** Je Tag ein Wert; bei mehreren gilt die zuletzt bearbeitete Angabe. */
function perDay(valuations: Valuation[], pick: (v: Valuation) => number | undefined): ValuePoint[] {
  const days = new Map<string, ValuePoint>()
  const ordered = [...valuations].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  for (const v of ordered) {
    const value = pick(v)
    if (value !== undefined) days.set(v.date, { date: v.date, value, ...(v.km === undefined ? {} : { km: v.km }) })
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export interface MonthCost { key: string; label: string; running: number; loss: number }

const monthKey = (date: string) => date.slice(0, 7)

/**
 * Verteilt den Wertverlust zwischen zwei Bewertungen gleichmäßig nach Tagen auf die Monate.
 * Gerechnet wird in Cent mit fortlaufender Rundung, damit die Summe genau dem Verlust entspricht.
 */
export function monthlyCosts(points: ValuePoint[], running: CostItem[]): MonthCost[] {
  if (points.length < 2) return []
  const [first, last] = [points[0], points[points.length - 1]]
  const months = new Map<string, { running: number; loss: number }>()
  for (let month = `${monthKey(first.date)}-01`; monthKey(month) <= monthKey(last.date); month = addMonths(month, 1)) months.set(monthKey(month), { running: 0, loss: 0 })
  points.slice(1).forEach((to, i) => {
    const from = points[i]
    const loss = cents(from.value) - cents(to.value)
    const days = daysBetween(from.date, to.date)
    if (days <= 0) months.get(monthKey(to.date))!.loss += loss
    for (let k = 1; k <= days; k++) months.get(monthKey(addDays(from.date, k)))!.loss += Math.round((loss * k) / days) - Math.round((loss * (k - 1)) / days)
  })
  for (const item of running) {
    const month = item.date && months.get(monthKey(item.date))
    if (month) month.running += cents(item.amount)
  }
  return [...months].map(([key, m]) => ({ key, label: `${key.slice(5)}/${key.slice(2, 4)}`, running: euro(m.running), loss: euro(m.loss) }))
}

/** Fehlende Beträge: Summen sind nur eine Untergrenze (`low`) oder können zu hoch sein (`high`). */
function gaps(sources: CostSources, items: CostItem[], from: string, to: string) {
  const inPeriod = (date?: string) => !date || (date >= from && date <= to)
  const undated = items.filter((i) => !i.date)
  const mods = (sources.modifications ?? []).filter((m) => inPeriod(modDate(m)) && incompleteCosts(m, sources))
  const missingProceeds = mods.some((m) => (m.status === 'Verkauft' && m.soldPrice === undefined) || (m.status === 'Retourniert' && m.refund === undefined))
  const missingCost = mods.some((m) => {
    const linked = linkedRecords(m, sources)
    return linked.length ? linked.some((l) => l.amount === undefined) : m.price === undefined
  })
  return {
    low: missingCost || sources.maintenance.some((e) => e.cost === undefined && inPeriod(e.date)) || undated.some((i) => i.amount > 0),
    high: missingProceeds || undated.some((i) => i.amount < 0),
    undated: undated.length,
    undatedSum: total(undated),
  }
}

export const uncertainty = ({ low, high }: { low: boolean; high: boolean }) => (high ? 'ca. ' : low ? 'mind. ' : '')

export const lossLabel = (loss?: number) => (loss !== undefined && loss < 0 ? 'Wertzuwachs' : 'Wertverlust')

export function analyzeValue(vehicle: Vehicle, valuations: Valuation[], sources: CostSources, today: string) {
  const counting = valuations.filter((v) => !v.deletedAt && !ignoredReason(v, vehicle, today))
  const market = perDay(counting, (v) => v.market)
  const { purchaseDate, purchasePrice, handoverKm, soldDate, soldPrice, soldKm } = vehicle
  const sale: ValuePoint | undefined = vehicle.status === 'Verkauft' && soldPrice !== undefined && soldDate && soldDate <= today && (!purchaseDate || soldDate >= purchaseDate)
    ? { date: soldDate, value: soldPrice, ...(soldKm === undefined ? {} : { km: soldKm }) }
    : undefined
  // Der Verkaufspreis ersetzt als Endwert eine Bewertung vom selben Tag.
  const points = sale ? [...market.filter((p) => p.date < sale.date), sale] : market
  const end = points.at(-1)
  const start = purchaseDate && purchasePrice !== undefined ? { date: purchaseDate, value: purchasePrice, ...(handoverKm === undefined ? {} : { km: handoverKm }) } : undefined

  const missing = [
    purchasePrice === undefined && 'Kaufpreis',
    !purchaseDate && 'Kaufdatum',
    !end && 'Bewertung mit Marktwert',
  ].filter((x): x is string => Boolean(x))

  const loss = purchasePrice !== undefined && end ? euro(cents(purchasePrice) - cents(end.value)) : undefined
  const days = purchaseDate && end ? daysBetween(purchaseDate, end.date) : undefined
  const driven = handoverKm !== undefined && end?.km !== undefined ? end.km - handoverKm : undefined
  const kmReason = handoverKm === undefined ? 'Kilometerstand bei Übernahme fehlt'
    : end?.km === undefined ? `Kilometerstand ${sale ? 'beim Verkauf' : 'der letzten Bewertung'} fehlt`
      : driven! < 100 ? 'erst ab 100 gefahrenen Kilometern' : undefined
  const base = loss === undefined || days === undefined ? `${missing.join(', ')} fehlt` : undefined

  const perYear: Figure = base ? no(base) : days! < 365 ? no('erst ab 365 Tagen Haltedauer') : { value: (loss! * 365) / days! }
  const perMonth: Figure = base ? no(base) : days! < 30 ? no('erst ab 30 Tagen Haltedauer') : { value: (loss! * 365) / 12 / days! }
  const change: Figure = base ? no(base) : days! < 365 ? no('erst ab 365 Tagen Haltedauer')
    : purchasePrice! <= 0 ? no('Kaufpreis ist 0 €') : { value: (Math.pow(end!.value / purchasePrice!, 365 / days!) - 1) * 100 }
  const perKm: Figure = loss === undefined ? no(`${missing.join(', ')} fehlt`) : kmReason ? no(kmReason) : { value: loss / driven! }

  let costs
  if (purchaseDate && end) {
    const items = collectCosts(sources, end.date)
    const running = items.filter((i) => i.date && i.date >= purchaseDate && i.date <= end.date)
    const outside = items.filter((i) => i.date && (i.date < purchaseDate || i.date > end.date))
    const sum = total(running)
    const economic = loss === undefined ? undefined : euro(cents(sum) + cents(loss))
    const history = start ? [start, ...points] : []
    costs = {
      running: sum,
      outside: { count: outside.length, sum: total(outside) },
      ...gaps(sources, items, purchaseDate, end.date),
      economic,
      payments: purchasePrice === undefined ? undefined : euro(cents(purchasePrice) + cents(sum) - cents(sale?.value ?? 0)),
      perKm: economic === undefined ? no(`${missing.join(', ')} fehlt`) : kmReason ? no(kmReason) : { value: economic / driven! } as Figure,
      months: monthlyCosts(history, running),
      /** Aufsummiert seit dem Kauf, je Stichtag. */
      timeline: history.map((p) => ({ date: p.date, running: total(running.filter((i) => i.date! <= p.date)), loss: euro(cents(start!.value) - cents(p.value)) })),
    }
  }

  const latest = (pick: (v: Valuation) => number | undefined) => perDay(counting, pick).at(-1)
  return {
    /** Zählende Bewertungen. */
    valuations: counting,
    points,
    start,
    end,
    sold: Boolean(sale),
    dealer: latest((v) => v.dealer),
    private: latest((v) => v.private),
    missing,
    loss,
    days,
    driven,
    perMonth,
    perYear,
    change,
    perKm,
    costs,
  }
}
export type ValueAnalysis = ReturnType<typeof analyzeValue>

/** Wertverlust nach Laufleistung, ab der Übernahme. */
export function lossByKm({ start, points }: Pick<ValueAnalysis, 'start' | 'points'>) {
  if (start?.km === undefined) return []
  const byKm = new Map([start, ...points].flatMap((p) => (p.km === undefined || p.km < start.km! ? [] : [[p.km, euro(cents(start.value) - cents(p.value))] as const])))
  return [...byKm].map(([km, loss]) => ({ km, loss })).sort((a, b) => a.km - b.km)
}

export const SCENARIOS = [
  { key: 'valueBest', label: 'Optimistisch' },
  { key: 'valueReal', label: 'Realistisch' },
  { key: 'valueWorst', label: 'Pessimistisch' },
] as const

/** Fortschreibung ab der letzten Bewertung mit eigenen Annahmen: Wert × (1 + p)^Jahre. */
export function scenarios(vehicle: Vehicle, { end, sold }: Pick<ValueAnalysis, 'end' | 'sold'>) {
  const years = vehicle.valueYears
  if (!end || sold || vehicle.status === 'Verkauft' || years === undefined || !validYears(years)) return []
  return SCENARIOS.flatMap(({ key, label }) => {
    const percent = vehicle[key]
    if (percent === undefined || !(percent >= -100)) return []
    const values = Array.from({ length: years + 1 }, (_, year) => ({ year, date: addMonths(end.date, year * 12), value: euro(cents(end.value * Math.pow(1 + percent / 100, year))) }))
    return [{ key, label, percent, values }]
  })
}
export type Scenario = ReturnType<typeof scenarios>[number]
