import { describe, expect, it } from 'vitest'
import { parseBackup } from '../backup'
import { sheets, toCsv } from '../export'
import type { Data } from '../../hooks/useData'
import { defaultSettings, defaultVehicle } from '../../data/defaults'
import { MOD_STATUS, type Expense, type MaintenanceEntry, type Modification, type RecurringTask } from '../../types'
import { collectCosts } from './costs'
import { filterMods, history, incompleteCosts, modCosts, modStats, safeLink, syncModTasks } from './modifications'

const base = { createdAt: '', updatedAt: '' }
const mod = (over: Partial<Modification> = {}): Modification => ({ ...base, id: 'm', title: 'Spoiler', category: 'Optik', status: 'Verbaut', linkedIds: [], ...over })
const paid = mod({ price: 300, installCost: 100, otherCost: 20, purchaseDate: '2026-01-10', installDate: '2026-02-01' })
const expense: Expense = { ...base, id: 'e', category: 'Umbauten', date: '2026-01-10', amount: 450 }
const service: MaintenanceEntry = { ...base, id: 'w', title: 'Einbau', category: 'Sonstiges', date: '2026-02-01', cost: 80 }
const none = { maintenance: [], expenses: [] }
const links = { maintenance: [service], expenses: [expense] }
const all = (modifications: Modification[], over = {}) => ({ maintenance: [], tireChanges: [], brakes: [], care: [], expenses: [], modifications, ...over })
const total = (m: Modification, over = {}) => collectCosts(all([m], over), '2027-01-01').reduce((a, i) => a + i.amount, 0)

describe('Kosten von Umbauten', () => {
  it('zählt je Status', () => {
    const expected = { Geplant: 0, Bestellt: 0, Gekauft: 420, Verbaut: 420, Ausgebaut: 420, Verkauft: 420, Retourniert: 420 }
    for (const status of MOD_STATUS) expect([status, total({ ...paid, status })]).toEqual([status, expected[status]])
  })
  it('bucht Kauf und Einbau getrennt zum jeweiligen Datum', () => {
    expect(collectCosts(all([paid])).map((i) => [i.amount, i.date, i.category])).toEqual([
      [300, '2026-01-10', 'Umbauten'], [100, '2026-02-01', 'Umbauten'], [20, '2026-02-01', 'Umbauten'],
    ])
    expect(collectCosts(all([{ ...paid, installDate: undefined, category: 'Zubehör' }])).map((i) => [i.date, i.category])).toEqual(Array(3).fill(['2026-01-10', 'Zubehör']))
  })
  it('zieht Erstattung und Verkaufserlös ab', () => {
    expect(total({ ...paid, status: 'Retourniert', refund: 300, refundDate: '2026-03-01' })).toBe(120)
    expect(total({ ...paid, status: 'Verkauft', soldPrice: 150, soldDate: '2026-05-01' })).toBe(270)
    // Ein alter Erlös zählt nicht, wenn der Status nicht mehr passt.
    expect(total({ ...paid, soldPrice: 150, refund: 10 })).toBe(420)
  })
  it('zählt verknüpfte Datensätze nur einmal', () => {
    const linked = { ...paid, linkedIds: ['e', 'w'] }
    // 450 Ausgabe + 80 Wartung + 20 weitere Kosten; Kaufpreis und Einbaukosten entfallen.
    expect(total(linked, links)).toBe(550)
    expect(modCosts(linked, links)).toMatchObject({ linked: 2, linkedSum: 530, total: 550 })
    expect(total({ ...linked, status: 'Verkauft', soldPrice: 50 }, links)).toBe(500)
    expect(modStats({ ...links, modifications: [linked, { ...linked, id: 'n', otherCost: undefined }] }, '2027-01-01', 30).spent).toBe(550)
  })
  it('nimmt wieder die eigenen Beträge, wenn der verknüpfte Datensatz gelöscht ist', () => {
    const linked = { ...paid, linkedIds: ['e'] }
    expect(modCosts(linked, { maintenance: [], expenses: [{ ...expense, deletedAt: 'x' }] }).total).toBe(420)
    expect(total(linked)).toBe(420)
  })
  it('behandelt fehlende Beträge nicht als 0', () => {
    expect(modCosts(mod(), none)).toMatchObject({ total: undefined, net: undefined, incomplete: true })
    expect(modCosts(mod({ installCost: 50 }), none)).toMatchObject({ total: 50, incomplete: true })
    expect(modCosts(mod({ price: 10, status: 'Verkauft' }), none).incomplete).toBe(true)
    expect(modCosts(mod({ linkedIds: ['w'] }), { maintenance: [{ ...service, cost: undefined }], expenses: [] })).toMatchObject({ total: undefined, incomplete: true })
    expect(incompleteCosts(mod({ status: 'Geplant' }), none)).toBe(false)
    expect(collectCosts(all([mod()]))).toEqual([])
  })
  it('weist geplante Investitionen und Kennzahlen aus', () => {
    const s = modStats({ ...none, modifications: [
      mod({ id: '1', status: 'Geplant', price: 500, installCost: 100 }),
      mod({ id: '2', status: 'Bestellt' }),
      mod({ id: '3', regRequired: 'Ja', warrantyEnd: '2027-01-20', price: 1 }),
      mod({ id: '4', regRequired: 'Ja', registered: 'Ja', warrantyEnd: '2027-06-01', price: 1 }),
    ] }, '2027-01-01', 14)
    expect(s).toMatchObject({ spent: 2, planned: 2, plannedSum: 600, plannedIncomplete: true, installed: 2, openRegistrations: 1, expiring: 1 })
  })
})

describe('Automatische Aufgaben', () => {
  const m = mod({ regRequired: 'Ja', warrantyEnd: '2028-01-01', checkDate: '2027-02-01' })
  const sync = (mm: Modification | undefined, existing: RecurringTask[] = []) => syncModTasks('m', mm, existing, '2027-01-01', 'jetzt')
  const apply = (mm: Modification | undefined, existing: RecurringTask[]) => {
    const changed = sync(mm, existing)
    return [...existing.filter((t) => !changed.some((c) => c.id === t.id)), ...changed]
  }
  const living = (t: RecurringTask[]) => t.filter((x) => !x.deletedAt).map((x) => x.id).sort()

  it('legt passende Aufgaben mit fester ID an und wiederholt nichts', () => {
    const created = sync(m)
    expect(living(created)).toEqual(['mod-m-eintragung', 'mod-m-garantie', 'mod-m-nachkontrolle'])
    expect(created.find((t) => t.id === 'mod-m-garantie')).toMatchObject({ once: true, sourceId: 'm', targetDate: '2028-01-01', autoDate: '2028-01-01' })
    expect(sync(m, created)).toEqual([])
    expect(living(sync(mod({ status: 'Bestellt', plannedDate: '2027-03-01' })))).toEqual(['mod-m-einbau'])
  })
  it('passt unbearbeitete an', () => {
    const next = apply({ ...m, title: 'Flügel', checkDate: '2027-03-01' }, sync(m))
    expect(next.find((t) => t.id === 'mod-m-nachkontrolle')).toMatchObject({ title: 'Nachkontrolle: Flügel', targetDate: '2027-03-01' })
  })
  it('lässt bearbeitete und erledigte stehen', () => {
    const edited = sync(m).map((t) => (t.id === 'mod-m-garantie' ? { ...t, title: 'Eigener Text' } : t.id === 'mod-m-eintragung' ? { ...t, lastDate: '2027-01-01' } : { ...t, notes: 'Notiz' }))
    expect(sync({ ...m, title: 'Neu', checkDate: '2027-05-01' }, edited)).toEqual([])
    expect(sync(undefined, edited)).toEqual([])
  })
  it('legt gelöschte Aufgaben nicht neu an', () => {
    const deleted = sync(m).map((t) => ({ ...t, deletedAt: 'x' }))
    expect(sync(m, deleted)).toEqual([])
    expect(sync({ ...m, title: 'Neu' }, deleted)).toEqual([])
  })
  it('entfernt bei entfallenem Anlass und legt später wieder an', () => {
    const gone = apply({ ...m, registered: 'Ja' }, sync(m))
    expect(gone.find((t) => t.id === 'mod-m-eintragung')).toMatchObject({ deletedAt: 'jetzt', autoRemoved: true })
    expect(living(apply(m, gone))).toContain('mod-m-eintragung')
  })
  it('lässt sich abschalten und räumt beim Löschen auf', () => {
    expect(sync({ ...m, noAutoTasks: true })).toEqual([])
    expect(living(apply({ ...m, noAutoTasks: true }, sync(m)))).toEqual([])
    expect(living(apply(undefined, sync(m)))).toEqual([])
  })
  it('legt für abgelaufene Garantien nichts Neues an', () => {
    expect(sync(mod({ warrantyEnd: '2026-01-01' }))).toEqual([])
  })
})

describe('Links, Filter und Verlauf', () => {
  it('erlaubt nur http und https', () => {
    expect(safeLink('https://example.com/a?b=1')).toBe('https://example.com/a?b=1')
    expect(safeLink(' HTTP://example.com ')).toBe('http://example.com/')
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc', 'example.com', '//example.com', 'https://', '', undefined]) expect(safeLink(bad)).toBeUndefined()
  })
  const mods = [
    mod({ id: '1', title: 'Beta', maker: 'Muster', price: 10, installDate: '2026-01-01' }),
    mod({ id: '2', title: 'Alpha', category: 'Felgen', status: 'Geplant', price: 99 }),
    mod({ id: '3', title: 'Gamma', purchaseDate: '2026-05-01', partNumber: 'AB-12' }),
  ]
  const ids = (o: Parameters<typeof filterMods>[2]) => filterMods(mods, none, o).map((x) => x.id).join('')
  it('filtert und sortiert', () => {
    expect(ids({})).toBe('312')
    expect(ids({ sort: 'Bezeichnung A–Z' })).toBe('213')
    expect(ids({ sort: 'Höchste Kosten' })).toBe('213')
    expect(ids({ sort: 'Kategorie' })).toBe('213')
    expect(ids({ query: 'muster beta' })).toBe('1')
    expect(ids({ query: 'ab-12' })).toBe('3')
    expect(ids({ category: 'Felgen' })).toBe('2')
    expect(ids({ status: 'Verbaut' })).toBe('31')
  })
  it('ordnet die Historie nach Datum', () => {
    expect(history(mods).map((e) => [e.mod.id, e.event])).toEqual([['3', 'Gekauft'], ['1', 'Eingebaut'], ['2', 'Geplant']])
  })
})

describe('Backup und Export', () => {
  const file = (data: object) => JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '2027-01-01T00:00:00.000Z', data })
  const record = { ...mod(), id: 'm', createdAt: 'a', updatedAt: 'a' }
  it('liest alte Backups ohne Umbauten', () => {
    expect(parseBackup(file({ maintenance: [] })).data.modifications).toEqual([])
  })
  it('behält neue Angaben und verwirft unsichere Links', () => {
    const data = parseBackup(file({
      modifications: [{ ...record, abe: 'Ja', link: 'javascript:alert(1)', linkedIds: undefined }],
      attachments: [{ id: 'a', createdAt: 'a', updatedAt: 'a', entryId: 'm', name: 'f.jpg', mime: 'image/jpeg', size: 1, dataUrl: 'data:image/jpeg;base64,AA==', kind: 'photo', stage: 'Vorher' }],
    })).data
    expect(data.modifications[0]).toMatchObject({ abe: 'Ja', linkedIds: [] })
    expect(data.modifications[0].link).toBeUndefined()
    expect(data.attachments[0]).toMatchObject({ kind: 'photo', stage: 'Vorher' })
  })
  it('weist unbekannte Status ab', () => {
    expect(() => parseBackup(file({ modifications: [{ ...record, status: 'Kaputt' }] }))).toThrow(/modifications/)
  })
  it('exportiert eine Tabelle mit Gesamtkosten und Verknüpfungen', () => {
    const d: Data = { vehicle: defaultVehicle(), settings: defaultSettings(), maintenance: [], tasks: [], expenses: [expense], tireChanges: [], measurements: [], wheelSets: [], brakes: [], care: [], modifications: [{ ...paid, linkedIds: ['e'] }] }
    const csv = toCsv(sheets(d).find((s) => s.name === 'Umbauten')!)
    expect(csv).toContain('Ausgabe: Umbauten · 10.01.2026')
    expect(csv).toContain('"470"')
  })
})
