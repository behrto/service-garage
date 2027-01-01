import { today } from '../format'
import { schedule } from './fixed'
import { modCostItems } from './modifications'
import { COST_CATEGORIES, type BrakeRecord, type CareEntry, type CostCategory, type Expense, type MaintenanceCategory, type MaintenanceEntry, type Modification, type TireChange, type WheelSet } from '../../types'

export interface CostItem {
  date?: string
  amount: number
  category: CostCategory
  label: string
}

const FROM_MAINTENANCE: Record<MaintenanceCategory, CostCategory> = {
  Ölwechsel: 'Ölwechsel', Inspektion: 'Inspektionen', Reparatur: 'Reparaturen', Reifen: 'Reifen', Bremsen: 'Bremsen', Zubehör: 'Zubehör', Sonstiges: 'Sonstiges',
}
const SERVICE: CostCategory[] = ['Ölwechsel', 'Inspektionen', 'Reifen', 'Bremsen', 'Reparaturen']

export interface CostSources {
  maintenance: MaintenanceEntry[]
  tireChanges: TireChange[]
  wheelSets?: WheelSet[]
  brakes: BrakeRecord[]
  care: CareEntry[]
  expenses: Expense[]
  modifications?: Modification[]
}

export function collectCosts(s: CostSources, asOf = today()): CostItem[] {
  const items: CostItem[] = []
  const add = (amount: number | undefined, date: string | undefined, category: CostCategory, label: string) => {
    if (amount !== undefined) items.push({ amount, date, category, label })
  }
  s.maintenance.forEach((e) => add(e.cost, e.date, FROM_MAINTENANCE[e.category], e.title))
  s.tireChanges.forEach((e) => add(e.cost, e.date, 'Reifen', 'Reifenwechsel'))
  s.wheelSets?.filter((w) => w.priceInCosts).forEach((w) => {
    add(w.price, w.boughtDate, 'Reifen', w.name)
    if (w.soldDate && w.soldPrice) add(-w.soldPrice, w.soldDate, 'Reifen', `Verkauf ${w.name}`)
  })
  s.brakes.forEach((e) => add(e.cost, e.date, 'Bremsen', `${e.part} ${e.axle}`))
  s.care.forEach((e) => add(e.cost, e.date, 'Fahrzeugpflege', e.type))
  for (const e of s.expenses) {
    const dates = e.interval ? schedule(e, asOf).dates : [e.date]
    for (const date of dates) add(e.amount, date, e.category, e.notes || e.category)
  }
  s.modifications?.forEach((m) => items.push(...modCostItems(m, s)))
  return items
}

const sum = (items: CostItem[]) => items.reduce((a, i) => a + i.amount, 0)
const monthIndex = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1
const monthKey = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`

export function summarize(items: CostItem[], today: string, drivenKm?: number) {
  const dated = items.filter((i) => i.date).sort((a, b) => a.date!.localeCompare(b.date!))
  const year = today.slice(0, 4)
  const first = dated.length ? monthIndex(dated[0].date!) : monthIndex(today)
  const last = Math.max(monthIndex(today), dated.length ? monthIndex(dated[dated.length - 1].date!) : 0)

  let running = 0
  const months = Array.from({ length: last - first + 1 }, (_, n) => {
    const key = monthKey(first + n)
    const amount = sum(dated.filter((i) => i.date!.startsWith(key)))
    running += amount
    return { key, label: `${key.slice(5)}/${key.slice(2, 4)}`, amount, total: running }
  })
  const years = [...new Set(dated.map((i) => i.date!.slice(0, 4)))].map((y) => ({ label: y, amount: sum(dated.filter((i) => i.date!.startsWith(y))) }))
  const total = sum(items)

  return {
    total,
    thisYear: sum(dated.filter((i) => i.date!.startsWith(year))),
    thisMonth: sum(dated.filter((i) => i.date!.startsWith(today.slice(0, 7)))),
    serviceThisYear: sum(dated.filter((i) => i.date!.startsWith(year) && SERVICE.includes(i.category))),
    service: sum(items.filter((i) => SERVICE.includes(i.category))),
    fuel: sum(items.filter((i) => i.category === 'Kraftstoff')),
    perMonth: dated.length ? sum(dated) / months.length : 0,
    perYear: years.length ? sum(dated) / years.length : 0,
    perKm: drivenKm && drivenKm > 0 ? total / drivenKm : undefined,
    undated: items.length - dated.length,
    byCategory: COST_CATEGORIES.map((c) => ({ label: c, amount: sum(items.filter((i) => i.category === c)) })).filter((c) => c.amount !== 0),
    months,
    years,
  }
}
