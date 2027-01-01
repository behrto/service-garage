import { describe, expect, it } from 'vitest'
import { parseBackup } from '../backup'
import { collectCosts } from './costs'
import { changeProblem, costPerKm, dotYears, mountedByChanges, setMileage, treadLimit, treadStats, wear, wheelIntervals, wheelStatus } from './tires'
import type { TireChange, TireMeasurement, WheelSet } from '../../types'

const base = { createdAt: '', updatedAt: '' }
const set = (id: string, over: Partial<WheelSet> = {}): WheelSet => ({ ...base, id, name: id.toUpperCase(), ...over })
const at = (date: string, km: number | undefined, wheelSetId: string, action?: TireChange['action']): TireChange => ({ ...base, id: `${date}-${wheelSetId}-${action}`, date, km, wheelSetId, action })
const tread = (date: string, km: number | undefined, mm: number, over: Partial<TireMeasurement> = {}): TireMeasurement => ({ ...base, id: date, date, km, wheelSetId: 'a', fl: mm, fr: mm, rl: mm, rr: mm, ...over })
const sets = [set('a'), set('b')]
const run = (changes: TireChange[], km?: number, all = sets, id = 'a') => setMileage(all.find((s) => s.id === id)!, wheelIntervals(changes, all, km))

describe('Laufleistung', () => {
  const season = [at('2029-04-01', 0, 'a'), at('2029-10-01', 10000, 'b'), at('2030-04-01', 20000, 'a')]
  it('zählt eine einfache Montage bis zum Fahrzeugstand', () => {
    expect(run([at('2030-01-01', 500, 'a')], 2500)).toMatchObject({ km: 2000, complete: true, intervals: [{ open: true }] })
  })
  it('summiert nur montierte Zeiträume', () => {
    expect(run(season, 25000).km).toBe(15000)
    expect(run(season, 25000, sets, 'b').km).toBe(10000)
  })
  it('endet bei einer Demontage ohne Folgesatz', () => {
    expect(run([...season, at('2030-10-01', 24000, 'a', 'Demontage')], 30000).km).toBe(14000)
  })
  it('rechnet nach Korrekturen neu, unabhängig von der Reihenfolge', () => {
    expect(run([season[2], { ...season[1], km: 8000 }, season[0]], 25000).km).toBe(13000)
  })
  it('addiert die Vorlaufleistung', () => {
    expect(run(season, 25000, [set('a', { initialKm: 3000 }), set('b')])).toMatchObject({ km: 18000, ownKm: 15000 })
  })
  it('meldet fehlende Stände statt 0 km', () => {
    const r = run([season[0], { ...season[1], km: undefined }, season[2]], 25000)
    expect(r).toMatchObject({ km: 5000, complete: false, intervals: [{ problem: 'Kilometerstand fehlt' }, {}] })
    expect(run([at('2030-01-01', undefined, 'a')], 9000).km).toBeUndefined()
    expect(run([], 9000)).toMatchObject({ km: undefined, complete: false })
  })
  it('wird nie negativ', () => {
    expect(run([at('2030-01-01', 9000, 'a')], 8000)).toMatchObject({ km: undefined, complete: false })
  })
  it('friert verkaufte Sätze ein', () => {
    const sold = [set('a', { soldDate: '2030-06-01', soldKm: 22000 }), set('b')]
    expect(run(season, 25000, sold).km).toBe(12000)
    expect(run([...season, at('2030-08-01', 23000, 'b')], 25000, sold).km).toBe(12000)
  })
  it('erkennt einen Widerspruch zur Markierung', () => {
    expect(run([season[0]], 5000, [set('a'), set('b', { mounted: true })]).complete).toBe(false)
  })
})

describe('Prüfung der Wechsel', () => {
  const line = [at('2030-01-01', 1000, 'a'), at('2030-06-01', 5000, 'b')]
  it('lehnt widersprüchliche Kilometerstände ab', () => {
    expect(changeProblem(at('2030-03-01', 6000, 'b'), line, sets)).toContain('späteren')
    expect(changeProblem(at('2030-07-01', 4000, 'a'), line, sets)).toContain('früheren')
    expect(changeProblem(at('2030-07-01', 7000, 'a'), line, sets)).toBeUndefined()
  })
  it('lehnt die Demontage eines nicht montierten Satzes ab', () => {
    expect(changeProblem(at('2030-07-01', 7000, 'a', 'Demontage'), line, sets)).toContain('nicht montiert')
    expect(changeProblem(at('2030-07-01', 7000, 'b', 'Demontage'), line, sets)).toBeUndefined()
  })
  it('lässt verkaufte Sätze nicht wieder montieren', () => {
    expect(changeProblem(at('2030-07-01', 7000, 'a'), line, [set('a', { soldDate: '2030-06-30' }), set('b')])).toContain('nicht mehr vorhanden')
  })
  it('kennt genau einen montierten Satz', () => {
    expect(mountedByChanges(line, sets)).toBe('b')
    expect(mountedByChanges([...line, at('2030-07-01', 7000, 'b', 'Demontage')], sets)).toBeUndefined()
  })
})

describe('Profil', () => {
  const mounted = (km: number) => run([at('2030-01-01', 0, 'a')], km)
  it('bildet Durchschnitt und Minimum auch aus Einzelmessungen', () => {
    expect(treadStats(tread('2030-01-01', 0, 6, { rr: 4 }))).toEqual({ avg: 5.5, min: 4 })
    expect(treadStats(tread('2030-01-01', 0, 6, { flI: 3, flM: 6, flO: 6 }))).toEqual({ avg: 5.75, min: 3 })
    expect(treadStats({ ...base, id: 'x', date: '2030-01-01', wheelSetId: 'a' })).toBeUndefined()
  })
  it('schätzt die Reststrecke ab der letzten Messung', () => {
    const w = wear(sets[0], [tread('2030-01-01', 0, 8), tread('2030-06-01', 10000, 6)], mounted(12000), 3)
    expect(w.per1000).toBeCloseTo(0.2)
    expect(w.remainingKm).toBe(13000)
  })
  it('nutzt die Anfangsprofiltiefe als erste Messung', () => {
    expect(wear(set('a', { initialTread: 8 }), [tread('2030-06-01', 10000, 6)], mounted(10000), 3).remainingKm).toBe(15000)
  })
  it('schätzt nicht ohne ausreichende Daten', () => {
    for (const m of [[], [tread('2030-01-01', 0, 8)], [tread('2030-01-01', 0, 8), tread('2030-02-01', 500, 7)], [tread('2030-01-01', 0, 8), tread('2030-02-01', 9000, 7.9)], [tread('2030-01-01', 0, 8), tread('2030-02-01', undefined, 6)]]) {
      const w = wear(sets[0], m, mounted(12000), 3)
      expect(w.remainingKm).toBeUndefined()
      expect(w.reason).toBeTruthy()
    }
  })
  it('beginnt nach neuen Reifen von vorn', () => {
    const w = wear(sets[0], [tread('2030-01-01', 0, 5), tread('2030-02-01', 5000, 8), tread('2030-03-01', 15000, 7)], mounted(15000), 3)
    expect(w.per1000).toBeCloseTo(0.1)
  })
  it('hält die persönliche Schwelle mindestens auf dem gesetzlichen Wert', () => {
    expect(treadLimit(set('a', { season: 'Winter' }), {})).toBe(4)
    expect(treadLimit(set('a', { season: 'Sommer' }), { treadSummer: 1 })).toBe(1.6)
  })
})

describe('Kosten, Status und Backup', () => {
  it('zieht den Verkaufserlös ab und rechnet nur mit vollständigen Strecken', () => {
    const s = set('a', { price: 1000, soldPrice: 400, initialKm: 5000 })
    expect(costPerKm(s, { km: 11000, ownKm: 6000, complete: true, intervals: [] })).toBe(0.1)
    expect(costPerKm(s, { km: 11000, ownKm: 6000, complete: false, intervals: [] })).toBeUndefined()
  })
  it('zählt den Kaufpreis nur auf Wunsch', () => {
    const sum = (w: WheelSet) => collectCosts({ maintenance: [], tireChanges: [], brakes: [], care: [], expenses: [], wheelSets: [w] }, '2031-01-01').reduce((a, i) => a + i.amount, 0)
    const s = set('a', { price: 1000, soldPrice: 400, soldDate: '2030-01-01' })
    expect([sum(s), sum({ ...s, priceInCosts: true })]).toEqual([0, 600])
  })
  it('leitet Status und Alter ab', () => {
    expect([{}, { mounted: true }, { soldDate: 'x' }, { soldDate: 'x', disposed: true }].map((o) => wheelStatus(set('a', o)))).toEqual(['Eingelagert', 'Montiert', 'Verkauft', 'Entsorgt'])
    expect(dotYears('DOT AB 0128', '2030-01-01')).toBeCloseTo(2, 1)
    expect([dotYears('5430', '2031-01-01'), dotYears('0140', '2031-01-01'), dotYears(undefined, '2031-01-01')]).toEqual([undefined, undefined, undefined])
  })
  it('liest alte und neue Backups', () => {
    const data = { wheelSets: [set('a', { mounted: true })], tireChanges: [at('2030-01-01', 100, 'a')], measurements: [tread('2030-01-01', 100, 7)] }
    const read = (d: object) => parseBackup(JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '', data: d })).data
    expect(read(data)).toMatchObject(JSON.parse(JSON.stringify(data)))
    expect(read({ ...data, tireChanges: [at('2030-01-01', undefined, 'a', 'Demontage')] }).tireChanges).toHaveLength(1)
    expect(() => read({ tireChanges: [{ ...at('2030-01-01', 1, 'a'), action: 'x' }] })).toThrow()
  })
})
