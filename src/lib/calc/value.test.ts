import { describe, expect, it } from 'vitest'
import { analyzeValue, ignoredReason, lossByKm, lossLabel, monthlyCosts, scenarioProblem, scenarios, uncertainty, valuationProblem } from './value'
import type { CostSources } from './costs'
import type { Expense, MaintenanceEntry, Modification, Valuation, Vehicle } from '../../types'

const base = (id: string) => ({ id, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
const car = (patch: Partial<Vehicle> = {}): Vehicle => ({ ...base('vehicle'), purchaseDate: '2024-01-01', purchasePrice: 20000, handoverKm: 10000, ...patch })
const val = (date: string, market: number | undefined, patch: Partial<Valuation> = {}): Valuation => ({ ...base(`v-${date}-${market}`), date, market, ...patch })
const expense = (id: string, date: string, amount: number, patch: Partial<Expense> = {}): Expense => ({ ...base(id), category: 'Sonstiges', date, amount, ...patch })
const work = (id: string, date: string | undefined, cost: number | undefined): MaintenanceEntry => ({ ...base(id), title: id, category: 'Sonstiges', date, cost })
const mod = (patch: Partial<Modification>): Modification => ({ ...base('m'), title: 'Teil', category: 'Exterieur', status: 'Verbaut', linkedIds: [], ...patch })
const none: CostSources = { maintenance: [], tireChanges: [], wheelSets: [], brakes: [], care: [], expenses: [], modifications: [] }
const src = (patch: Partial<CostSources>): CostSources => ({ ...none, ...patch })
const TODAY = '2026-06-30'
const run = (vehicle: Vehicle, valuations: Valuation[], sources = none) => analyzeValue(vehicle, valuations, sources, TODAY)

describe('Kennzahlen', () => {
  // 01.01.2024 bis 01.01.2026 sind 731 Tage (2024 ist ein Schaltjahr).
  const a = run(car(), [val('2026-01-01', 16000, { km: 40000 })], src({ expenses: [expense('e', '2024-05-01', 1000)], maintenance: [work('w', '2025-05-01', 500)] }))

  it('Wertverlust je Monat, Jahr, Kilometer und jährliche Entwicklung', () => {
    expect(a.days).toBe(731)
    expect(a.loss).toBe(4000)
    expect(a.perYear.value).toBeCloseTo(1997.264, 3) // 4000 × 365 / 731
    expect(a.perMonth.value).toBeCloseTo(166.4387, 3) // ein Zwölftel davon
    expect(a.change.value).toBeCloseTo(-10.5436, 3) // (16000/20000)^(365/731) − 1
    expect(a.driven).toBe(30000)
    expect(a.perKm.value).toBeCloseTo(0.133333, 5)
  })

  it('wirtschaftliche Kosten und Zahlungen ohne Doppelzählung des Kaufpreises', () => {
    expect(a.costs).toMatchObject({ running: 1500, economic: 5500, payments: 21500, low: false, high: false })
    expect(a.costs!.perKm.value).toBeCloseTo(0.183333, 5) // 5500 / 30000
    expect(a.costs!.timeline).toEqual([
      { date: '2024-01-01', running: 0, loss: 0 },
      { date: '2026-01-01', running: 1500, loss: 4000 },
    ])
  })

  it('Wertzuwachs ist ein negativer Verlust', () => {
    const up = run(car({ purchasePrice: 10000 }), [val('2025-01-01', 12000)])
    expect(up.loss).toBe(-2000)
    expect(lossLabel(up.loss)).toBe('Wertzuwachs')
    expect(up.change.value).toBeGreaterThan(0)
    expect(up.costs!.economic).toBe(-2000)
    expect(lossLabel(0)).toBe('Wertverlust')
  })

  it('rundet auf Cent', () => {
    expect(run(car({ purchasePrice: 0.3 }), [val('2025-01-01', 0.1)]).loss).toBe(0.2)
    expect(run(car(), [val('2025-01-01', 19999.99)], src({ expenses: [expense('a', '2024-02-01', 0.1), expense('b', '2024-02-02', 0.2)] })).costs).toMatchObject({ running: 0.3, economic: 0.31 })
  })

  it('Wert 0 und Kaufpreis 0', () => {
    expect(run(car(), [val('2025-06-01', 0)]).change.value).toBe(-100)
    const gift = run(car({ purchasePrice: 0 }), [val('2025-06-01', 500)])
    expect(gift.loss).toBe(-500)
    expect(gift.change.reason).toBe('Kaufpreis ist 0 €')
  })
})

describe('Welche Bewertungen zählen', () => {
  it('nur eine Bewertung genügt', () => {
    const a = run(car(), [val('2025-01-01', 17000)])
    expect([a.loss, a.points.length, a.costs!.timeline.length]).toEqual([3000, 1, 2])
    expect(a.perKm.reason).toBe('Kilometerstand der letzten Bewertung fehlt')
  })

  it('Zukunft und vor dem Kauf zählen nicht, Kauftag und heute schon', () => {
    expect(ignoredReason(val('2026-07-01', 1), car(), TODAY)).toBe('liegt in der Zukunft')
    expect(ignoredReason(val('2023-12-31', 1), car(), TODAY)).toBe('liegt vor dem Kauf')
    expect(ignoredReason(val('2024-01-01', 1), car(), TODAY)).toBeUndefined()
    expect(ignoredReason(val(TODAY, 1), car(), TODAY)).toBeUndefined()
    const a = run(car(), [val('2023-12-31', 1), val('2025-01-01', 15000), val('2027-01-01', 2)])
    expect(a.points.map((p) => p.value)).toEqual([15000])
    expect(a.valuations).toHaveLength(1)
  })

  it('am selben Tag gilt die zuletzt bearbeitete, Gelöschtes nie', () => {
    const older = val('2025-01-01', 15000, { id: 'a', updatedAt: '2026-01-02T00:00:00.000Z' })
    const newer = val('2025-01-01', 14000, { id: 'b', updatedAt: '2026-01-03T00:00:00.000Z' })
    for (const list of [[older, newer], [newer, older]]) expect(run(car(), list).points).toEqual([{ date: '2025-01-01', value: 14000 }])
    expect(run(car(), [older, { ...newer, deletedAt: 'x' }]).end!.value).toBe(15000)
  })

  it('am Kauftag: kein Zeitraum, aber Verlust gegenüber dem Preis', () => {
    const a = run(car(), [val('2024-01-01', 18000)])
    expect([a.days, a.loss, a.perMonth.reason]).toEqual([0, 2000, 'erst ab 30 Tagen Haltedauer'])
    expect(a.costs!.months).toEqual([{ key: '2024-01', label: '01/24', running: 0, loss: 2000 }])
  })

  it('Händler- und Privatpreis bleiben getrennt von der Wertkurve', () => {
    const a = run(car(), [val('2025-01-01', 17000, { dealer: 14000 }), val('2025-06-01', undefined, { private: 16500 })])
    expect(a.end).toEqual({ date: '2025-01-01', value: 17000 })
    expect([a.dealer!.value, a.private!.value, a.private!.date]).toEqual([14000, 16500, '2025-06-01'])
    const only = run(car(), [val('2025-01-01', undefined, { dealer: 14000 })])
    expect([only.loss, only.end, only.costs]).toEqual([undefined, undefined, undefined])
    expect(only.missing).toEqual(['Bewertung mit Marktwert'])
  })
})

describe('Fehlende Angaben nie als 0', () => {
  it('ohne Kaufpreis: kein Verlust, Ausgaben trotzdem', () => {
    const a = run(car({ purchasePrice: undefined }), [val('2025-01-01', 17000)], src({ expenses: [expense('e', '2024-06-01', 50)] }))
    expect([a.loss, a.costs!.economic, a.costs!.payments, a.costs!.running]).toEqual([undefined, undefined, undefined, 50])
    expect(a.missing).toEqual(['Kaufpreis'])
    expect(a.perYear.reason).toBe('Kaufpreis fehlt')
    expect(a.costs!.timeline).toEqual([])
  })

  it('ohne Kaufdatum: Verlust ja, Zeitraum nein', () => {
    const a = run(car({ purchaseDate: undefined }), [val('2025-01-01', 17000, { km: 20000 })])
    expect([a.loss, a.days, a.costs]).toEqual([3000, undefined, undefined])
    expect(a.perKm.value).toBeCloseTo(0.3)
    expect(a.perMonth.reason).toBe('Kaufdatum fehlt')
  })

  it('ohne Kilometerstand bei Übernahme', () => {
    const a = run(car({ handoverKm: undefined }), [val('2025-01-01', 17000, { km: 20000 })])
    expect([a.driven, a.perKm.reason, a.costs!.perKm.reason]).toEqual([undefined, 'Kilometerstand bei Übernahme fehlt', 'Kilometerstand bei Übernahme fehlt'])
    expect(lossByKm(a)).toEqual([])
  })

  it('fehlende Beträge und Daten kennzeichnen die Summe', () => {
    const v = [val('2025-01-01', 17000)]
    expect(uncertainty(run(car(), v).costs!)).toBe('')
    expect(uncertainty(run(car(), v, src({ maintenance: [work('w', '2024-03-01', undefined)] })).costs!)).toBe('mind. ')
    // Außerhalb des Zeitraums stört eine Lücke nicht.
    expect(uncertainty(run(car(), v, src({ maintenance: [work('w', '2025-03-01', undefined)] })).costs!)).toBe('')
    const undated = run(car(), v, src({ maintenance: [work('w', undefined, 80)] })).costs!
    expect([undated.low, undated.undated, undated.undatedSum, undated.running]).toEqual([true, 1, 80, 0])
    const sold = run(car(), v, src({ modifications: [mod({ status: 'Verkauft', price: 100, purchaseDate: '2024-02-01' })] })).costs!
    expect([sold.low, sold.high, uncertainty(sold)]).toEqual([false, true, 'ca. '])
  })
})

describe('Grenzen', () => {
  const at = (date: string, km = 10100) => run(car({ purchaseDate: '2025-01-01' }), [val(date, 19000, { km })])
  it('30 und 365 Tage', () => {
    expect(at('2025-01-30').perMonth.reason).toBe('erst ab 30 Tagen Haltedauer') // 29 Tage
    expect(at('2025-01-31').perMonth.value).toBeCloseTo(1013.89, 2) // 1000 × 365 / 12 / 30
    expect(at('2025-12-31').perYear.reason).toBe('erst ab 365 Tagen Haltedauer') // 364 Tage
    expect(at('2025-12-31').change.reason).toBeDefined()
    expect(at('2026-01-01').perYear.value).toBe(1000)
    expect(at('2026-01-01').change.value).toBeCloseTo(-5)
  })
  it('100 Kilometer', () => {
    expect(at('2025-06-01', 10099).perKm.reason).toBe('erst ab 100 gefahrenen Kilometern')
    expect(at('2025-06-01', 10099).costs!.perKm.reason).toBe('erst ab 100 gefahrenen Kilometern')
    expect(at('2025-06-01', 10100).perKm.value).toBe(10)
    expect(at('2025-06-01', 9000).perKm.value).toBeUndefined()
  })
  it('Schaltjahr', () => {
    expect(run(car({ purchaseDate: '2024-02-28' }), [val('2025-02-28', 19000)]).days).toBe(366)
    expect(run(car({ purchaseDate: '2025-02-28' }), [val('2026-02-28', 19000)]).days).toBe(365)
  })
})

describe('Verkauftes Fahrzeug', () => {
  const sold = car({ status: 'Verkauft', soldDate: '2025-07-01', soldPrice: 15000, soldKm: 25000 })
  const sources = src({ expenses: [expense('p', '2025-01-15', 100, { category: 'Versicherung', interval: 'monatlich' })] })

  it('Verkaufspreis ist der Endwert; Raten und Bewertungen danach zählen nicht', () => {
    const a = run(sold, [val('2025-01-01', 17000), val('2025-07-01', 16000), val('2026-01-01', 9000)], sources)
    expect(a.sold).toBe(true)
    expect(a.points.map((p) => p.value)).toEqual([17000, 15000])
    expect(a.loss).toBe(5000)
    expect(a.driven).toBe(15000)
    // Raten am 15.01. bis 15.06.2025.
    expect(a.costs).toMatchObject({ running: 600, economic: 5600, payments: 5600 })
    expect(scenarios({ ...sold, valueYears: 3, valueReal: -10 }, a)).toEqual([])
  })

  it('ohne Verkaufspreis gilt die letzte Bewertung', () => {
    const a = run({ ...sold, soldPrice: undefined }, [val('2025-01-01', 17000)], sources)
    expect([a.sold, a.end!.value, a.costs!.payments]).toEqual([false, 17000, 20000])
    expect(scenarios({ ...sold, soldPrice: undefined, valueYears: 3, valueReal: -10 }, a)).toEqual([])
  })

  it('Verkauf ganz ohne Bewertung', () => {
    const a = run(sold, [])
    expect([a.loss, a.valuations.length, a.perYear.value !== undefined]).toEqual([5000, 0, true])
  })
})

describe('Laufende Ausgaben', () => {
  it('Zahlungspläne nur im Zeitraum, Monatsende auch nach dem Februar', () => {
    const plan = expense('p', '2024-11-30', 10, { interval: 'monatlich', category: 'Kfz-Steuer' })
    const a = run(car({ purchaseDate: '2025-01-31' }), [val('2025-04-30', 19000)], src({ expenses: [plan] }))
    // 28.02., 30.03., 30.04.2025; die Raten davor liegen vor dem Kauf.
    expect(a.costs!.running).toBe(30)
    expect(a.costs!.outside).toEqual({ count: 3, sum: 30 })
  })

  it('Umbauten mit Verkaufserlös und Summe ohne Doppelzählung', () => {
    const sources = src({
      maintenance: [work('w', '2024-02-01', 300)],
      expenses: [expense('e', '2024-03-01', 70)],
      care: [{ ...base('c'), type: 'Wäsche', date: '2024-03-02', cost: 15 }],
      brakes: [{ ...base('b'), date: '2024-04-01', axle: 'vorne', part: 'Beläge', action: 'Wechsel', cost: 120 }],
      tireChanges: [{ ...base('t'), date: '2024-04-02', wheelSetId: 's', cost: 40 }],
      wheelSets: [{ ...base('s'), name: 'Satz', priceInCosts: true, price: 800, boughtDate: '2024-04-02', soldPrice: 200, soldDate: '2024-11-01' }],
      modifications: [
        mod({ status: 'Verkauft', price: 1000, installCost: 200, purchaseDate: '2024-05-01', soldPrice: 400, soldDate: '2024-12-01' }),
        // Kauf und Einbau stehen schon in der Wartung „w“ und zählen nicht noch einmal.
        mod({ id: 'm2', linkedIds: ['w'], price: 999, installCost: 99, otherCost: 25, installDate: '2024-02-01' }),
      ],
    })
    const a = run(car(), [val('2025-01-01', 18000)], sources)
    // 300 + 70 + 15 + 120 + 40 + 800 − 200 + 1000 + 200 − 400 + 25
    expect(a.costs!.running).toBe(1970)
    expect(a.costs!.economic).toBe(3970)
    expect(a.costs!.payments).toBe(21970)
  })
})

describe('Monatliche Verteilung', () => {
  it('teilt den Verlust nach Tagen auf die Monate', () => {
    expect(monthlyCosts([{ date: '2025-01-30', value: 100 }, { date: '2025-02-03', value: 96 }], [])).toEqual([
      { key: '2025-01', label: '01/25', running: 0, loss: 1 },
      { key: '2025-02', label: '02/25', running: 0, loss: 3 },
    ])
  })

  it('ergibt in Summe genau Wertverlust und Ausgaben, auch mit Zuwachs und Restcent', () => {
    const sources = src({ expenses: [expense('p', '2024-01-07', 33.33, { interval: 'monatlich', category: 'Versicherung' })] })
    const a = run(car({ purchaseDate: '2024-01-07', purchasePrice: 10000.01 }), [val('2024-03-19', 9000), val('2024-08-02', 9500.5), val('2025-11-30', 7000.03)], sources)
    const cents = (pick: 'loss' | 'running') => a.costs!.months.reduce((s, m) => s + Math.round(m[pick] * 100), 0)
    expect(a.loss).toBe(2999.98)
    expect(cents('loss')).toBe(299998)
    expect(cents('running')).toBe(Math.round(a.costs!.running * 100))
    expect(a.costs!.months).toHaveLength(23)
    expect(a.costs!.months.find((m) => m.key === '2024-05')!.loss).toBeLessThan(0)
  })

  it('Wertverlust nach Laufleistung', () => {
    const a = run(car(), [val('2024-06-01', 19000, { km: 15000 }), val('2025-01-01', 18000, { km: 22000 }), val('2025-06-01', 17000)])
    expect(lossByKm(a)).toEqual([{ km: 10000, loss: 0 }, { km: 15000, loss: 1000 }, { km: 22000, loss: 2000 }])
  })
})

describe('Szenarien', () => {
  const end = { date: '2024-02-29', value: 12000 }
  const plan = car({ valueBest: 0, valueReal: -10, valueWorst: -100, valueYears: 3 })

  it('Wert × (1 + p)^Jahre ab der letzten Bewertung', () => {
    const [best, real, worst] = scenarios(plan, { end, sold: false })
    expect(best.values.map((v) => v.value)).toEqual([12000, 12000, 12000, 12000])
    expect(real.values.map((v) => v.value)).toEqual([12000, 10800, 9720, 8748])
    expect(worst.values.map((v) => v.value)).toEqual([12000, 0, 0, 0])
    expect(real.values.map((v) => v.date)).toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28'])
  })

  it('ohne Prozentsatz, Zeitraum oder Bewertung keine Annahme', () => {
    expect(scenarios(car({ valueYears: 3 }), { end, sold: false })).toEqual([])
    for (const valueYears of [undefined, 0, 11, 2.5]) expect(scenarios({ ...plan, valueYears }, { end, sold: false })).toEqual([])
    expect(scenarios(plan, { end: undefined, sold: false })).toEqual([])
    expect(scenarios(car({ valueReal: 5, valueYears: 1 }), { end, sold: false }).map((s) => s.label)).toEqual(['Realistisch'])
  })
})

describe('Eingaben prüfen', () => {
  it('Bewertung braucht Datum und einen Betrag ab 0', () => {
    expect(valuationProblem({ date: '2025-01-01', dealer: 0 })).toBeUndefined()
    expect(valuationProblem({ date: '2025-01-01', km: 5 })).toMatch('mindestens einen Wert')
    expect(valuationProblem({ market: 5 })).toMatch('Datum')
    expect(valuationProblem({ date: '2025-01-01', market: -1 })).toMatch('negativ')
    expect(valuationProblem({ date: '2025-01-01', market: 1, km: -1 })).toMatch('negativ')
  })

  it('Annahmen: −100 bis 100 % und 1 bis 10 Jahre, nur Geändertes wird geprüft', () => {
    expect(scenarioProblem({ valueReal: -100, valueBest: 100, valueYears: 10 })).toBeUndefined()
    expect(scenarioProblem({ valueReal: -101 })).toMatch('100')
    expect(scenarioProblem({ valueYears: 11 })).toMatch('Jahren')
    expect(scenarioProblem({ valueYears: 1.5 })).toMatch('Jahren')
    expect(scenarioProblem({ valueYears: 20 }, { valueYears: 20 })).toBeUndefined()
  })
})
