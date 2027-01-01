import { describe, expect, it } from 'vitest'
import { evaluateTask, gearboxTitle, type Context } from './tasks'
import { collectCosts, summarize } from './costs'
import { setMileage, wheelIntervals } from './tires'
import { oilIntervals } from './oil'
import { addMonths } from '../format'
import { selectableSets } from '../../features/fields'
import type { MaintenanceEntry, RecurringTask, TireChange, WheelSet } from '../../types'

const base = { createdAt: '', updatedAt: '' }
const oil = (id: string, km: number, date?: string, cost?: number): MaintenanceEntry => ({ ...base, id, title: 'Ölwechsel', category: 'Ölwechsel', km, date, cost })
const task: RecurringTask = { ...base, id: 't', title: 'Öl', category: 'Motor', priority: 'hoch', kmMin: 10000, kmMax: 12000, months: 12, linkOil: true }
const mileageOf = (changes: TireChange[], sets: WheelSet[], km: number) => Object.fromEntries(sets.map((s) => [s.id, setMileage(s, wheelIntervals(changes, sets, km)).km]))
const ctx = (over: Partial<Context>): Context => ({ today: '2030-01-10', currentKm: 20000, annualKm: 18250, soonKm: 1000, soonDays: 30, maintenance: [oil('a', 20000, '2030-01-10')], ...over })

describe('Fälligkeit', () => {
  it('berechnet km- und Datumsgrenzen aus dem letzten Ölwechsel', () => {
    const s = evaluateTask(task, ctx({}))
    expect([s.status, s.dueKm, s.latestKm, s.dueDate]).toEqual(['ok', 30000, 32000, '2031-01-10'])
  })
  it('meldet demnächst und überfällig nach Kilometern', () => {
    expect(evaluateTask(task, ctx({ currentKm: 29200 })).status).toBe('soon')
    expect(evaluateTask(task, ctx({ currentKm: 32001 })).status).toBe('overdue')
  })
  it('meldet überfällig nach Zeit', () => {
    expect(evaluateTask(task, ctx({ today: '2031-01-11' })).status).toBe('overdue')
  })
  it('unterscheidet offenes Intervall und nie durchgeführt', () => {
    expect(evaluateTask({ ...task, kmMin: undefined, months: undefined }, ctx({})).status).toBe('open')
    expect(evaluateTask(task, ctx({ maintenance: [] })).status).toBe('never')
  })
  it('behandelt Monatsenden', () => expect(addMonths('2030-01-31', 1)).toBe('2030-02-28'))
})

describe('Auswertungen', () => {
  it('rechnet Ölintervalle', () => expect(oilIntervals([oil('b', 15000), oil('a', 5000)])[0].km).toBe(10000))
  it('summiert Kosten, auch ohne Datum', () => {
    const items = collectCosts({ maintenance: [oil('a', 1, '2030-01-01', 100), oil('b', 2, undefined, 50)], tireChanges: [], brakes: [], care: [], expenses: [] })
    const s = summarize(items, '2030-02-01', 1500)
    expect([s.total, s.thisYear, s.perMonth, s.perKm, s.undated]).toEqual([150, 100, 50, 0.1, 1])
  })
  it('verteilt Laufleistung auf Radsätze', () => {
    const c = (km: number, wheelSetId: string): TireChange => ({ ...base, id: String(km), date: '2030-01-01', km, wheelSetId })
    expect(mileageOf([c(0, 'x'), c(5000, 'y'), c(8000, 'x')], [{ ...base, id: 'x', name: 'x' }, { ...base, id: 'y', name: 'y' }], 9000)).toEqual({ x: 6000, y: 3000 })
  })
})

describe('Getriebeaufgabe', () => {
  const t: RecurringTask = { ...task, id: 't-dsg', key: 'dsg', title: 'Getriebe-Service' }
  it('nennt DSG nur bei DSG-Getriebe', () => {
    expect(gearboxTitle(t, '7-Gang-DSG').title).toBe('DSG-Service')
    expect(gearboxTitle({ ...t, title: 'DSG-Service' }, 'Schaltgetriebe').title).toBe('Getriebe-Service')
    expect(gearboxTitle(t).title).toBe('Getriebe-Service')
  })
  it('lässt eigene Titel unverändert', () => expect(gearboxTitle({ ...t, title: 'Getriebeöl' }, 'DSG').title).toBe('Getriebeöl'))
})

describe('Verkaufte Radsätze', () => {
  it('zählen nach dem letzten Wechsel nicht weiter', () => {
    const change: TireChange = { ...base, id: 'c', date: '2030-01-01', km: 1000, wheelSetId: 'x' }
    const sold = { ...base, id: 'x', name: 'x', soldDate: '2031-01-01' }
    // Ohne Kilometerstand beim Abgang ist die Strecke unbekannt, nicht 0.
    expect(mileageOf([change], [sold], 9000)).toEqual({ x: undefined })
    expect(mileageOf([change], [{ ...sold, soldKm: 4000 }], 9000)).toEqual({ x: 3000 })
  })
  it('stehen nur für vorhandene Verweise noch zur Wahl', () => {
    const sets = [{ ...base, id: 'alt', name: 'Alt', soldDate: '2030-01-01' }, { ...base, id: 'neu', name: 'Neu' }]
    expect(selectableSets(sets).map((s) => s.id)).toEqual(['neu'])
    expect(selectableSets(sets, 'alt').map((s) => s.id)).toEqual(['alt', 'neu'])
  })
})
