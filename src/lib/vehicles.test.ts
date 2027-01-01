import { describe, expect, it } from 'vitest'
import { defaultSettings, defaultTasks, defaultVehicle } from '../data/defaults'
import type { Data } from '../hooks/useData'
import type { RecurringTask, Vehicle } from '../types'
import { parseBackup, splitAttachments, unknownVehicles } from './backup'
import { costsAsOf, garageStats, type GarageSources } from './calc/garage'
import { linkTargets } from './calc/documents'
import { huTask } from './calc/hu'
import { evaluateTask, gearboxTitle } from './calc/tasks'
import { adoptData, adoptRecord, deleteBlocker, fileSlug, pickVehicle, startVehicle, vehicleLabel } from './calc/vehicles'
import { OWNED_TABLES, TABLE_NAMES } from './db'
import { fileSuffix, sheets, toCsv } from './export'

const base = (id: string) => ({ id, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
const car = (id: string, extra: Partial<Vehicle> = {}): Vehicle => ({ ...base(id), ...extra })
const settings = defaultSettings()
const emptyData = (): Record<string, object[]> => Object.fromEntries(TABLE_NAMES.map((t) => [t, []]))

describe('Umstellung und Import', () => {
  it('ordnet in jeder fahrzeugbezogenen Tabelle dem ersten Fahrzeug zu, auch Gelöschtes', () => {
    const data = emptyData()
    for (const t of OWNED_TABLES) data[t] = [{ ...base(`${t}-1`) }, { ...base(`${t}-2`), deletedAt: '2026-02-01' }]
    data.vehicle = [car('vehicle')]
    const out = adoptData(data, 'jetzt')
    for (const t of OWNED_TABLES) expect(out[t].map((r) => (r as { vehicleId?: string }).vehicleId), t).toEqual(['vehicle', 'vehicle'])
    expect(out.vehicle).toHaveLength(1)
    expect(data[OWNED_TABLES[0]][0]).not.toHaveProperty('vehicleId')
  })

  it('erfasst jede Tabelle außer Fahrzeug und Einstellungen', () => {
    expect([...OWNED_TABLES, 'vehicle', 'settings'].sort()).toEqual([...TABLE_NAMES].sort())
  })

  it('ergänzt die Kennung alter Standardaufgaben, fremde IDs bleiben ohne', () => {
    const tasks = ['t-hu', 't-oil-change', 't-dsg', 'mod-x-garantie', 'frei'].map((id) => ({ id }) as RecurringTask)
    tasks.forEach((t) => adoptRecord('tasks', t))
    expect(tasks.map((t) => t.key)).toEqual(['hu', 'oil-change', 'dsg', undefined, undefined])
    expect(defaultTasks().every((t) => t.id === `t-${t.key}`)).toBe(true)
  })

  it('folgt bei Nachzüglern dem verknüpften Datensatz', () => {
    const lookup = (t: string, id: string) => (t === 'wheelSets' && id === 's' ? { vehicleId: 'b' } : t === 'care' ? { vehicleId: 'c' } : undefined)
    const change = { id: '1', wheelSetId: 's' } as { id: string; wheelSetId: string; vehicleId?: string }
    const doc = { id: '2', links: [{ table: 'care' as const, id: 'x' }] } as { id: string; links: { table: 'care'; id: string }[]; vehicleId?: string }
    adoptRecord('tireChanges', change, lookup)
    adoptRecord('attachments', doc, lookup)
    expect([change.vehicleId, doc.vehicleId]).toEqual(['b', 'c'])
  })

  it('legt für unbekannte Fahrzeuge ein Ersatzfahrzeug an, statt Einträge zu verwerfen', () => {
    const data = emptyData()
    data.vehicle = [car('vehicle')]
    data.care = [{ ...base('c'), vehicleId: 'weg' }]
    const out = adoptData(data, 'jetzt')
    expect(out.care).toHaveLength(1)
    expect(out.vehicle[1]).toMatchObject({ id: 'weg', name: 'Wiederhergestelltes Fahrzeug', status: 'Archiviert' })
  })

  const backup = (data: object) => parseBackup(JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '2026-05-01T00:00:00.000Z', data }))
  const restore = (data: object) => {
    const parsed = backup(data)
    return adoptData({ ...parsed.data, ...splitAttachments(parsed.data) } as unknown as Record<string, object[]>, 'jetzt')
  }

  it('meldet vor dem Einspielen Einträge ohne Fahrzeug', () => {
    const care = { ...base('c'), type: 'x', date: '2026-01-01' }
    expect(unknownVehicles(backup({ vehicle: [base('vehicle')], care: [{ ...care, vehicleId: 'weg' }] }))).toEqual(['weg'])
    expect(unknownVehicles(backup({ vehicle: [base('vehicle')], care: [care] }))).toEqual([])
  })

  it('liest ein altes Backup ohne vehicleId und key', () => {
    const out = restore({
      vehicle: [base('vehicle')],
      tasks: [{ ...base('t-hu'), title: 'HU', category: 'HU', priority: 'hoch' }],
      maintenance: [{ ...base('w'), title: 'Öl', category: 'Ölwechsel' }],
      attachments: [{ ...base('a'), entryId: 'w', name: 'a.pdf', mime: 'application/pdf', size: 1, dataUrl: 'data:,x' }],
    })
    expect(out.tasks[0]).toMatchObject({ vehicleId: 'vehicle', key: 'hu' })
    expect(out.maintenance[0]).toMatchObject({ vehicleId: 'vehicle' })
    expect(out.attachments[0]).toMatchObject({ vehicleId: 'vehicle', links: [{ table: 'maintenance', id: 'w' }] })
  })

  it('behält in einem Backup mit zwei Fahrzeugen alle Angaben', () => {
    const data = {
      vehicle: [base('vehicle'), { ...base('b'), name: 'Zweitwagen', plate: 'XX-TEST 1', vin: 'TESTFIN0000000001', status: 'Verkauft', soldDate: '2026-04-01', soldPrice: 10, soldKm: 5, purchaseDate: '2026-01-01', purchasePrice: 20 }],
      tasks: [{ ...base('b:hu'), vehicleId: 'b', key: 'hu', title: 'HU', category: 'HU', priority: 'hoch' }],
      care: [{ ...base('c'), vehicleId: 'b', type: 'Wäsche', date: '2026-01-01' }],
      attachments: [{ ...base('i'), vehicleId: 'b', kind: 'vehicle', links: [{ table: 'vehicle', id: 'b' }], name: 'i.jpg', mime: 'image/jpeg', size: 1, dataUrl: 'data:,x' }],
      settings: [{ ...base('settings'), accent: '#000000', soonKm: 1, soonDays: 1, setupDone: true, activeVehicleId: 'b', defaultVehicleId: 'vehicle' }],
    }
    const out = restore(data)
    expect(out.vehicle).toEqual(data.vehicle)
    expect(out.care[0]).toMatchObject({ vehicleId: 'b' })
    expect(out.tasks[0]).toMatchObject({ vehicleId: 'b', key: 'hu' })
    expect(out.attachments[0]).toMatchObject({ vehicleId: 'b', kind: 'vehicle' })
    expect(out.settings[0]).toMatchObject({ activeVehicleId: 'b', defaultVehicleId: 'vehicle' })
  })
})

describe('Auswahl und Löschschutz', () => {
  const a = car('a')
  const b = car('b')
  const sold = car('c', { status: 'Verkauft' })

  it('startet mit dem Standardfahrzeug, sonst mit dem zuletzt aktiven, sonst mit einem vorhandenen', () => {
    expect(startVehicle([a, b], { defaultVehicleId: 'b', activeVehicleId: 'a' })).toBe(b)
    expect(startVehicle([a, b], { activeVehicleId: 'b' })).toBe(b)
    expect(startVehicle([a, b], { activeVehicleId: 'weg', defaultVehicleId: 'weg' })).toBe(a)
    expect(startVehicle([a, sold], { defaultVehicleId: 'c', activeVehicleId: 'a' })).toBe(a)
    expect(pickVehicle([sold, b], undefined, 'weg')).toBe(b)
  })

  it('schützt das letzte aktive und das einzige Fahrzeug', () => {
    expect(deleteBlocker([a], 'a')).toBeTruthy()
    expect(deleteBlocker([a, sold], 'a')).toBeTruthy()
    expect(deleteBlocker([a, sold], 'c')).toBeUndefined()
    expect(deleteBlocker([a, b], 'a')).toBeUndefined()
  })

  it('bezeichnet Fahrzeuge und bereinigt Dateinamen', () => {
    expect(vehicleLabel(car('a', { make: 'Test', model: 'Auto' }))).toBe('Test Auto')
    expect(vehicleLabel(car('a', { name: 'Stadtflitzer', make: 'Test' }))).toBe('Stadtflitzer')
    expect(fileSlug('../Öko Wagen: "2"/')).toBe('Öko-Wagen-2')
    expect(fileSlug('***')).toBe('Fahrzeug')
    expect(fileSuffix({ vehicle: a, vehicles: [a] })).toBe('')
    expect(fileSuffix({ vehicle: car('a', { name: 'Kombi' }), vehicles: [a, b] })).toBe('-Kombi')
  })
})

describe('Standardaufgaben und HU je Fahrzeug', () => {
  it('vergibt eigene IDs mit gleicher Kennung', () => {
    const first = defaultTasks()
    const second = defaultTasks('b')
    expect(second.map((t) => t.key)).toEqual(first.map((t) => t.key))
    expect(second.every((t) => t.id === `b:${t.key}` && t.vehicleId === 'b')).toBe(true)
    expect(new Set([...first, ...second].map((t) => t.id)).size).toBe(first.length * 2)
    expect(huTask('2027-05').id).toBe('t-hu')
    expect(huTask('2027-05', undefined, 'b')).toMatchObject({ id: 'b:hu', key: 'hu' })
  })

  it('erkennt HU und Getriebe an der Kennung, nicht an der ID', () => {
    const hu = { ...base('b:hu'), ...huTask('2027-05', undefined, 'b') }
    const context = { today: '2027-01-01', soonKm: 1000, soonDays: 30, maintenance: [] }
    expect(evaluateTask(hu, context)).toMatchObject({ dueDate: '2027-05-31', status: 'ok' })
    const dsg = defaultTasks('b').find((t) => t.key === 'dsg')!
    expect(gearboxTitle(dsg, '7-Gang-DSG').title).toBe('DSG-Service')
    const targets = linkTargets({ vehicle: car('b'), maintenance: [], expenses: [], wheelSets: [], tireChanges: [], brakes: [], care: [], modifications: [], tasks: [hu] })
    expect(targets.get('tasks:b:hu')?.category).toBe('HU-/AU-Bericht')
  })
})

describe('Garage', () => {
  const vehicles = [car('vehicle', { currentKm: 20000 }), car('b', { currentKm: 500 }), car('c', { status: 'Verkauft', soldDate: '2026-03-15' })]
  const all: GarageSources = {
    vehicles,
    tasks: [...defaultTasks(), ...defaultTasks('b'), ...defaultTasks('c')].map((t) => (t.key === 'battery' ? { ...t, lastDate: '2020-01-01' } : t))
      .concat({ ...base('b:hu'), ...huTask('2027-03', undefined, 'b'), vehicleId: 'b' }),
    maintenance: [
      { ...base('w1'), title: 'A', category: 'Reparatur', date: '2027-01-01', cost: 100 },
      { ...base('w2'), vehicleId: 'b', title: 'B', category: 'Reparatur', date: '2026-05-01', cost: 40 },
      { ...base('w3'), vehicleId: 'b', title: 'C', category: 'Reparatur' },
    ],
    expenses: [{ ...base('e'), vehicleId: 'c', category: 'Versicherung', date: '2026-01-01', amount: 10, interval: 'monatlich' }],
    tireChanges: [], wheelSets: [], brakes: [], care: [], modifications: [],
  }
  const [first, second, former] = garageStats(all, settings, '2027-01-01')

  it('rechnet Kosten je Fahrzeug getrennt', () => {
    expect([first.total, first.thisYear, first.incomplete]).toEqual([100, 100, false])
    expect([second.total, second.thisYear, second.incomplete]).toEqual([40, 0, true])
  })

  it('zeigt nächste HU und fällige Aufgaben nur für aktive Fahrzeuge', () => {
    expect([first.overdue, second.overdue, former.overdue]).toEqual([1, 1, 0])
    expect(second.hu?.dueDate).toBe('2027-03-31')
    expect(first.hu).toBeUndefined()
    expect([former.next, former.hu, former.open]).toEqual([undefined, undefined, 0])
  })

  it('zählt Zahlungspläne nach dem Verkauf nicht weiter', () => {
    expect(former.total).toBe(30)
    expect(costsAsOf(vehicles[0], '2027-01-01')).toBe('2027-01-01')
    expect(costsAsOf(vehicles[2], '2027-01-01')).toBe('2026-03-15')
  })
})

describe('Export ohne Kennzeichen und FIN', () => {
  const vehicle = car('vehicle', { make: 'Test', plate: 'XX-TEST 1', vin: 'TESTFIN0000000001', purchasePrice: 5000 })
  const data: Data = {
    vehicle, settings: defaultSettings(), maintenance: [], tasks: [], expenses: [], tireChanges: [], measurements: [], wheelSets: [], brakes: [], care: [], modifications: [],
    attachments: [{ ...base('i'), vehicleId: 'vehicle', kind: 'vehicle', links: [], linkIds: [], name: 'bild.jpg', mime: 'image/jpeg', size: 1 }],
  }
  const text = (sensitive?: boolean) => sheets(data, { sensitive }).map(toCsv).join('\n')

  it('lässt beides standardmäßig weg und nimmt es nur auf Wunsch mit', () => {
    expect(text()).not.toMatch(/XX-TEST|TESTFIN|Kennzeichen|FIN/)
    expect(text(true)).toContain('XX-TEST 1')
    expect(text(true)).toContain('TESTFIN0000000001')
  })

  it('führt das Fahrzeugbild nicht als Dokument', () => {
    expect(sheets(data).find((s) => s.name === 'Dokumente')!.rows).toHaveLength(0)
  })

  it('zählt den Kaufpreis nicht zu den Kosten', () => {
    expect(garageStats({ vehicles: [vehicle], tasks: [], maintenance: [], expenses: [], tireChanges: [], wheelSets: [], brakes: [], care: [], modifications: [] }, settings, '2027-01-01')[0].total).toBe(0)
  })

  it('nutzt beim ersten Fahrzeug weiter die neutralen Startwerte', () => {
    expect(defaultVehicle().id).toBe('vehicle')
  })
})
