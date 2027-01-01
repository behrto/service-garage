/**
 * Trennung der Fahrzeuge mit dem echten `loadData` und `save()`. Nur die Datenbank ist durch
 * eine kleine Nachbildung im Speicher ersetzt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = { id: string; vehicleId?: string; deletedAt?: string; [key: string]: unknown }

const store = vi.hoisted(() => {
  const tables = new Map<string, Map<string, Record<string, unknown>>>()
  const rows = (name: string) => tables.get(name) ?? tables.set(name, new Map()).get(name)!
  const table = (name: string) => {
    const all = () => [...rows(name).values()].map((r) => ({ ...r }))
    const query = (keep: (r: Record<string, unknown>) => boolean) => ({
      toArray: async () => all().filter(keep),
      filter: (more: (r: Record<string, unknown>) => boolean) => query((r) => keep(r) && more(r)),
      modify: async (change: Record<string, unknown>) => all().filter(keep).forEach((r) => rows(name).set(r.id as string, { ...r, ...change })),
    })
    return {
      get: async (id: string) => rows(name).has(id) ? { ...rows(name).get(id)! } : undefined,
      put: async (r: Record<string, unknown>) => void rows(name).set(r.id as string, { ...r }),
      add: async (r: Record<string, unknown>) => void rows(name).set(r.id as string, { ...r }),
      bulkGet: async (ids: string[]) => ids.map((id) => rows(name).get(id)),
      bulkPut: async (list: Record<string, unknown>[]) => list.forEach((r) => rows(name).set(r.id as string, { ...r })),
      update: async (id: string, patch: object) => { const r = rows(name).get(id); if (r) rows(name).set(id, { ...r, ...patch }) },
      toArray: async () => all(),
      filter: query,
      where: (key: string) => ({ equals: (value: unknown) => query((r) => r[key] === value) }),
    }
  }
  const handles = new Map<string, ReturnType<typeof table>>()
  const handle = (name: string) => handles.get(name) ?? handles.set(name, table(name)).get(name)!
  const db = new Proxy({}, {
    get: (_, name: string) => name === 'table' ? handle : name === 'transaction' ? (...args: unknown[]) => (args.at(-1) as () => unknown)() : handle(name),
  })
  return { db, rows, reset: () => tables.clear() }
})
vi.mock('./db', async (original) => ({ ...(await original<typeof import('./db')>()), db: store.db }))

import { loadData } from '../hooks/useData'
import { OWNED_TABLES, TABLE_NAMES } from './db'
import { createDocument, save } from './repo'
import { setShownVehicle } from './vehicleState'

const base = (id: string) => ({ id, createdAt: '2026-01-01', updatedAt: '2026-01-01' })
const put = (table: string, row: Row) => store.rows(table).set(row.id, row)
const stored = (table: string, id: string) => store.rows(table).get(id) as Row

/** Das Nötigste, damit `save` den Datensatz annimmt. */
const DRAFTS: Record<string, object> = {
  tireChanges: { date: '2026-01-02', wheelSetId: '' },
  valuations: { date: '2026-01-02', market: 1 },
  modifications: { title: 'x', status: 'Gekauft', category: 'Sonstiges', linkedIds: [] },
}

beforeEach(() => {
  store.reset()
  put('vehicle', base('vehicle'))
  put('vehicle', { ...base('b'), createdAt: '2026-02-01' })
  setShownVehicle('vehicle')
})

describe.each(OWNED_TABLES)('Trennung der Fahrzeuge: %s', (table) => {
  it('lädt nur Datensätze des gewählten Fahrzeugs', async () => {
    put(table, { ...base('a'), vehicleId: 'vehicle' })
    put(table, { ...base('b1'), vehicleId: 'b' })
    put(table, { ...base('weg'), vehicleId: 'b', deletedAt: '2026-03-01' })
    for (const [wanted, id] of [['vehicle', 'a'], ['b', 'b1']]) {
      const data = await loadData(wanted) as unknown as Record<string, Row[]>
      expect(data[table].map((r) => r.id)).toEqual([id])
    }
  })

  if (table === 'attachments') {
    it('gibt Dokumenten das angezeigte Fahrzeug oder das des verknüpften Eintrags', async () => {
      put('care', { ...base('c'), vehicleId: 'vehicle' })
      setShownVehicle('b')
      const doc = { name: 'a.pdf', mime: 'application/pdf', size: 1, dataUrl: 'data:,x' }
      expect(stored(table, await createDocument(doc)).vehicleId).toBe('b')
      expect(stored(table, await createDocument({ ...doc, links: [{ table: 'care', id: 'c' }] })).vehicleId).toBe('vehicle')
      await expect(createDocument({ ...doc, vehicleId: 'b', links: [{ table: 'care', id: 'c' }] })).rejects.toThrow('innerhalb desselben Fahrzeugs')
      await expect(save(table, {} as never)).rejects.toThrow('Dokumentfunktionen')
    })
    return
  }

  it('speichert Neues beim angezeigten Fahrzeug und behält es beim Bearbeiten', async () => {
    put('wheelSets', { ...base('rad'), vehicleId: 'b', name: 'Satz' })
    setShownVehicle('b')
    const draft = { ...DRAFTS[table], ...(table === 'tireChanges' ? { wheelSetId: 'rad' } : {}) }
    const id = await save(table, draft as never)
    expect(stored(table, id).vehicleId).toBe('b')
    // Inzwischen wurde gewechselt.
    setShownVehicle('vehicle')
    await save(table, { ...draft, id } as never)
    expect(stored(table, id).vehicleId).toBe('b')
  })

  it('speichert nichts in ein gelöschtes Fahrzeug', async () => {
    setShownVehicle('gelöscht')
    await expect(save(table, (DRAFTS[table] ?? {}) as never)).rejects.toThrow('gelöscht')
  })
})

describe('Trennung der Fahrzeuge', () => {
  it('lädt jede Tabelle, damit eine neue auffällt', async () => {
    const data = await loadData('b')
    for (const table of TABLE_NAMES) expect(data, table).toHaveProperty(table)
  })

  it('lehnt Verweise auf Datensätze eines anderen Fahrzeugs ab', async () => {
    put('wheelSets', { ...base('rad'), vehicleId: 'b' })
    put('expenses', { ...base('aus'), vehicleId: 'b' })
    await expect(save('measurements', { date: '2026-01-01', wheelSetId: 'rad' })).rejects.toThrow('innerhalb desselben Fahrzeugs')
    await expect(save('modifications', { title: 'x', status: 'Gekauft', category: 'Sonstiges', linkedIds: ['aus'] })).rejects.toThrow('innerhalb desselben Fahrzeugs')
  })

  it('übernimmt Kilometerstand und Aufgaben nur beim Fahrzeug des Eintrags', async () => {
    put('vehicle', { ...base('vehicle'), currentKm: 90000 } as Row)
    setShownVehicle('b')
    await save('care', { type: 'Wäsche', date: '2026-01-01', km: 1200 })
    expect([stored('vehicle', 'b').currentKm, stored('vehicle', 'vehicle').currentKm]).toEqual([1200, 90000])
    const id = await save('modifications', { title: 'Teil', status: 'Verbaut', category: 'Sonstiges', linkedIds: [], regRequired: 'Ja' })
    expect(stored('tasks', `mod-${id}-eintragung`).vehicleId).toBe('b')
  })
})

describe('Bewertungen speichern', () => {
  it('verlangt einen Betrag und übernimmt den Kilometerstand nur bis heute', async () => {
    await expect(save('valuations', { date: '2026-01-01', km: 5 })).rejects.toThrow('mindestens einen Wert')
    await save('valuations', { date: '2999-01-01', km: 99000, market: 1 })
    expect(stored('vehicle', 'vehicle').currentKm).toBeUndefined()
    await save('valuations', { date: '2026-01-01', km: 5000, market: 1 })
    expect(stored('vehicle', 'vehicle').currentKm).toBe(5000)
  })

  it('lehnt unmögliche Annahmen am Fahrzeug ab', async () => {
    await expect(save('vehicle', { ...base('vehicle'), valueReal: -150 } as never)).rejects.toThrow('100')
  })
})
