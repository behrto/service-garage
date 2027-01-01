/** Bewertungen in Backup, Abgleich, Zuordnung zu Fahrzeugen und Tabellenexport. */
import { describe, expect, it } from 'vitest'
import { defaultVehicle } from '../../data/defaults'
import { parseBackup, splitAttachments, unknownVehicles } from '../backup'
import { SCHEMA_VERSION, TABLE_NAMES, OWNED_TABLES } from '../db'
import { cell, sheets, toCsv } from '../export'
import { adoptData } from './vehicles'
import { canKeepBoth, reconcile, resolve, stamp, type Key, type Rec, type State, type Version } from '../sync/engine'
import { buildFile, FORMAT, parseFile } from '../sync/format'
import type { Data } from '../../hooks/useData'

const t = '2026-01-01T00:00:00.000Z'
const rating: Rec = { id: 'b1', createdAt: t, updatedAt: t, vehicleId: 'vehicle', date: '2025-05-01', km: 20000, market: 15000, dealer: 13000, private: 16000, source: 'Schätzung', notes: 'Testnotiz' }
const backup = (data: object) => JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '', data })
const car = { ...defaultVehicle(), listPrice: 30000, valueBest: -2.5, valueReal: -8, valueWorst: -15, valueYears: 5 }

describe('Backup', () => {
  it('Datenbankversion 6 mit eigener Tabelle je Fahrzeug', () => {
    expect(SCHEMA_VERSION).toBe(6)
    expect(TABLE_NAMES).toContain('valuations')
    expect(OWNED_TABLES).toContain('valuations')
  })

  it('alte Dateien ohne Bewertungen bleiben lesbar', () => {
    const old = parseBackup(backup({ vehicle: [defaultVehicle()] }))
    expect(old.data.valuations).toEqual([])
    expect(old.data.vehicle[0]).not.toHaveProperty('listPrice')
    expect(splitAttachments(old.data).files).toEqual([])
  })

  it('neue Dateien behalten alle Angaben, negative Prozentsätze eingeschlossen', () => {
    const data = parseBackup(backup({ vehicle: [car], valuations: [rating] })).data
    expect(data.valuations).toEqual([rating])
    expect(data.vehicle[0]).toEqual(car)
  })

  it('lehnt Beschädigtes ab, aber keinen zusammengeführten Datensatz ohne Betrag', () => {
    for (const bad of [{ date: '1.5.2025' }, { market: -1 }, { dealer: '5' }]) expect(() => parseBackup(backup({ valuations: [{ ...rating, ...bad }] }))).toThrow('valuations')
    const empty = { id: 'x', createdAt: t, updatedAt: t, date: '2025-01-01' }
    expect(parseBackup(backup({ valuations: [empty] })).data.valuations).toEqual([empty])
  })

  it('Bewertungen ohne passendes Fahrzeug bleiben getrennt erhalten', () => {
    const parsed = parseBackup(backup({ vehicle: [defaultVehicle()], valuations: [{ ...rating, vehicleId: 'fehlt' }, { ...rating, id: 'b2', vehicleId: undefined }] }))
    expect(unknownVehicles(parsed)).toEqual(['fehlt'])
    const adopted = adoptData(parsed.data as unknown as Record<string, { vehicleId?: string; id: string }[]>, t)
    expect(adopted.valuations.map((v) => v.vehicleId)).toEqual(['fehlt', 'vehicle'])
    expect(adopted.vehicle.map((v) => v.id)).toEqual(['vehicle', 'fehlt'])
  })
})

const state = (device: string, records: [Key, Rec][], tracked: State['tracked'] = new Map()): State => ({ device, local: new Map(records), tracked, conflicts: new Map() })
const remote = (s: State) => new Map(stamp(s, '2026-03-01T00:00:00.000Z')) as Map<Key, Version>
const now = { now: '2026-04-01T00:00:00.000Z' }
const K = 'valuations/b1'
const V = 'vehicle/vehicle'

describe('Abgleich', () => {
  const start: [Key, Rec][] = [[V, car as unknown as Rec], [K, rating]]
  const known = stamp(state('a', start), t)
  const change = (device: string, patch: Partial<Record<Key, object>>) =>
    state(device, start.map(([k, r]) => [k, { ...r, ...patch[k] } as Rec]), known)

  it('Format bleibt 1; die Abgleichdatei transportiert Bewertungen und Annahmen', () => {
    expect(FORMAT).toBe(1)
    const file = parseFile(buildFile({ device: { id: 'a', name: 'a' }, names: {}, tracked: known, withContent: new Set(), writtenAt: '' }))
    expect(file.records.get(K)!.data).toEqual(rating)
    expect(file.records.get(V)!.data!.valueReal).toBe(-8)
  })

  it('führt verschiedene Felder zusammen, auch zwei Annahmen am Fahrzeug', () => {
    const result = reconcile(change('a', { [K]: { market: 14000 }, [V]: { valueReal: -9 } }), [remote(change('b', { [K]: { dealer: 12000 }, [V]: { valueWorst: -20 } }))], now)
    expect(result.conflicts.size).toBe(0)
    expect(result.writes.get(K)).toMatchObject({ market: 14000, dealer: 12000 })
    expect(result.writes.get(V)).toMatchObject({ valueReal: -9, valueWorst: -20 })
  })

  it('selbes Feld: Konflikt, beide Fassungen bleiben, auch beide behalten', () => {
    const mine = change('a', { [K]: { market: 14000 } })
    const result = reconcile(mine, [remote(change('b', { [K]: { market: 13000 } }))], now)
    expect(result.conflicts.get(K)!.others[0].data!.market).toBe(13000)
    expect(result.writes.has(K)).toBe(false)
    expect(canKeepBoth(K, rating, rating)).toBe(true)
    const after = resolve({ ...mine, tracked: result.tracked, conflicts: result.conflicts }, K, { keep: 'both', index: 0, newId: 'kopie' }, now.now)
    expect(after.writes.get('valuations/kopie')).toMatchObject({ id: 'kopie', market: 13000, vehicleId: 'vehicle' })
  })

  it('ein älterer Stand ohne Bewertungen löscht nichts', () => {
    const old = state('alt', [[V, defaultVehicle() as unknown as Rec]])
    const result = reconcile(state('a', start, known), [remote(old)], now)
    expect(result.writes.has(K)).toBe(false)
    expect(result.writes.get(V)?.listPrice ?? car.listPrice).toBe(30000)
    expect(result.tracked.get(K)!.data).toEqual(rating)
  })
})

describe('Tabellenexport', () => {
  const data = { maintenance: [], tireChanges: [], care: [], brakes: [], expenses: [], vehicle: car, wheelSets: [], measurements: [], tasks: [], modifications: [], valuations: [rating] } as unknown as Data

  it('Bewertungen und Fahrzeugangaben in CSV und Excel', () => {
    const all = sheets(data)
    const csv = toCsv(all.find((s) => s.name === 'Bewertungen')!)
    expect(csv).toContain('"Händlerankauf (€)"')
    expect(csv).toContain('"2025-05-01";"20000";"15000";"13000";"16000";"Schätzung";"Testnotiz"')
    const vehicle = all[0]
    const value = (key: string) => cell(car, vehicle.columns.find((c) => c.key === key)!)
    expect([value('listPrice'), value('valueReal'), value('valueYears')]).toEqual([30000, -8, 5])
  })

  it('die Druckansicht lässt Bewertungen und Annahmen weg', () => {
    const print = sheets(data, { valuation: false })
    expect(print.map((s) => s.name)).not.toContain('Bewertungen')
    expect(print[0].columns.map((c) => c.key).filter((k) => /^value|listPrice/.test(k))).toEqual([])
  })
})
