/** Abgleichlogik und Ablauf mit Geräten und Cloud im Arbeitsspeicher. */
import { describe, expect, it } from 'vitest'
import { defaultSettings, defaultTasks, defaultVehicle } from '../../data/defaults'
import { runSync, type Applied, type Meta, type Options, type Snapshot, type Store } from './cycle'
import { content, keyOf, pendingCount, reconcile, resolve, stable, vehicleClash, type Key, type Rec, type Version } from './engine'
import { buildFile, Damaged, NewerFormat, parseFile } from './format'
import { SyncError, type Provider } from './provider'

let clock = 0
const time = () => new Date(Date.UTC(2026, 0, 1) + ++clock * 1000).toISOString()
let ids = 0
const env = { now: time, newId: () => `neu${++ids}` }

/** Gemeinsamer Cloud-Speicher mit Protokoll der Schreibzugriffe. */
class Cloud {
  states = new Map<string, { text: string; rev: number }>()
  contents = new Map<string, string>()
  log: string[] = []
  rev = 0
  fail?: (operation: string) => Error | undefined
  folder = 'ordner'
  private check(op: string) {
    const err = this.fail?.(op)
    if (err) throw err
  }
  provider(): Provider {
    return {
      open: async (known) => ({ folderId: this.folder, moved: Boolean(known) && known !== this.folder }),
      list: async () => { this.check('list'); return { states: new Map([...this.states].map(([d, s]) => [d, String(s.rev)])), contents: new Set(this.contents.keys()) } },
      readState: async (d) => this.states.get(d)!.text,
      writeState: async (d, text) => { this.check('writeState'); this.states.set(d, { text, rev: ++this.rev }); this.log.push(`state:${d}`); return String(this.rev) },
      removeState: async (d) => { this.states.delete(d); this.log.push(`remove:${d}`) },
      readContent: async (id) => { this.check('readContent'); return this.contents.get(id)! },
      writeContent: async (id, url) => { this.check('writeContent'); this.contents.set(id, url); this.log.push(`content:${id}`) },
      clear: async () => { this.states.clear(); this.contents.clear() },
    }
  }
}

/** Ein Gerät: Datentabellen und Abgleichstand im Speicher. */
class Device implements Store {
  local = new Map<Key, Rec>()
  tracked: Snapshot['tracked'] = new Map()
  conflicts: Snapshot['conflicts'] = new Map()
  files = new Map<string, string>()
  meta: Meta
  applied = 0
  beforeApply?: () => void

  constructor(name: string, { fresh = true } = {}) {
    this.meta = { id: 'sync', deviceId: name, deviceName: name, epoch: 0, seen: {}, names: {}, awaiting: [] }
    if (fresh) {
      this.set('vehicle', defaultVehicle())
      this.set('settings', defaultSettings())
      for (const t of defaultTasks()) this.set('tasks', t)
    }
  }
  set(table: string, record: object) {
    const r = record as Rec
    this.local.set(keyOf(table, r.id), structuredClone(r))
  }
  get(table: string, id: string) {
    return this.local.get(keyOf(table, id)) as Record<string, any> | undefined
  }
  /** Anlegen oder ändern wie über die App. */
  edit(table: string, id: string, patch: object) {
    const old = this.get(table, id)
    const now = time()
    this.set(table, { createdAt: now, ...(table === 'vehicle' || table === 'settings' ? {} : { vehicleId: 'vehicle' }), ...old, ...patch, id, updatedAt: now })
  }
  remove(table: string, id: string) {
    this.local.delete(keyOf(table, id))
    this.files.delete(id)
    const t = this.tracked.get(keyOf(table, id))
    if (t) this.tracked.set(t.key, { ...t, gone: true })
  }
  snapshot(): Snapshot {
    return structuredClone({ meta: this.meta, device: this.meta.deviceId, local: this.local, tracked: this.tracked, conflicts: this.conflicts, files: new Set(this.files.keys()) })
  }
  async load() {
    return this.snapshot()
  }
  async apply(from: Snapshot, next: Applied) {
    this.beforeApply?.()
    const mark = (s: Snapshot) => stable([[...s.local], [...s.tracked], [...s.conflicts], s.meta.epoch])
    if (mark(this.snapshot()) !== mark(from)) return false
    for (const [key, data] of next.writes) {
      this.applied++
      if (data) this.local.set(key, structuredClone(data))
      else {
        this.local.delete(key)
        if (key.startsWith('attachments/')) this.files.delete(key.slice(12))
      }
    }
    this.tracked = structuredClone(next.tracked)
    this.conflicts = structuredClone(next.conflicts)
    this.meta = { ...this.meta, ...next.meta }
    return true
  }
  async patch(patch: Partial<Meta>) {
    this.meta = { ...this.meta, ...patch }
  }
  async readFile(id: string) {
    return this.files.get(id)
  }
  async writeFile(id: string, url: string) {
    if (this.local.has(keyOf('attachments', id))) this.files.set(id, url)
    this.meta.awaiting = this.meta.awaiting.filter((x) => x !== id)
  }
  /** Wie `restoreBackup`: Daten ersetzt, Abgleich gesperrt. */
  restore(copy: Map<Key, Rec>) {
    this.local = structuredClone(copy)
    this.meta = { ...this.meta, decision: 'restore', epoch: this.meta.epoch + 1 }
  }
  /** Inhalte ohne Zeitstempel, zum Vergleich zweier Geräte. */
  state() {
    return [...this.local].map(([k, r]) => `${k} ${content(k.split('/')[0], r)}`).sort()
  }
}

const sync = (d: Device, cloud: Cloud, options?: Options) => runSync(d, cloud.provider(), env, options)
const ok = async (d: Device, cloud: Cloud, options?: Options) => expect((await sync(d, cloud, options)).status).toBe('ok')
const round = async (cloud: Cloud, devices: Device[], times = 2) => {
  for (let i = 0; i < times; i++) for (const d of devices) await ok(d, cloud)
}
const expense = (amount: number, more: object = {}) => ({ category: 'Sonstiges', date: '2026-02-01', amount, ...more })

/** Zwei verbundene Geräte mit gemeinsamem Stand. */
async function pair(names = ['a', 'b']) {
  const cloud = new Cloud()
  const [a, ...rest] = names.map((n) => new Device(n))
  a.edit('vehicle', 'vehicle', { make: 'Test', model: 'Auto', currentKm: 1000 })
  a.edit('expenses', 'e1', expense(10, { notes: 'Start' }))
  await ok(a, cloud)
  for (const d of rest) await ok(d, cloud)
  await round(cloud, [a, ...rest])
  return { cloud, a, b: rest[0], c: rest[1] }
}

const versionMap = (entries: [Key, Version][]) => new Map(entries)
const rec = (id: string, patch: object = {}) => ({ id, createdAt: '2026-01-01', updatedAt: '2026-01-01', vehicleId: 'vehicle', ...patch })

describe('Versionsvergleich', () => {
  const key = 'expenses/x'
  const base = { tracked: new Map([[key, { key, vv: { a: 2 }, data: rec('x', { amount: 1 }), history: [] }]]), conflicts: new Map(), device: 'a', local: new Map([[key, rec('x', { amount: 1 })]]) }
  const run = (vv: Record<string, number>, amount: number) => reconcile(base, [versionMap([[key, { vv, data: rec('x', { amount }) }]])], { now: time() })

  it('übernimmt die neuere und behält sich gegenüber der älteren', () => {
    expect(run({ a: 2, b: 1 }, 5).writes.get(key)?.amount).toBe(5)
    expect(run({ a: 1 }, 5).writes.size).toBe(0)
    expect(run({ a: 1 }, 5).conflicts.size).toBe(0)
  })
  it('meldet gleichzeitige Änderungen ohne Basis als Konflikt und behält die eigene', () => {
    const result = run({ b: 1 }, 5)
    expect(result.writes.size).toBe(0)
    expect(result.conflicts.get(key)?.others[0].data?.amount).toBe(5)
  })
  it('behandelt gleiche Zähler mit verschiedenem Inhalt nicht als dieselbe Fassung', () => {
    expect(run({ a: 2 }, 7).conflicts.size).toBe(1)
  })
})

describe('Abgleich zweier Geräte', () => {
  it('überträgt Neues, Änderungen und Löschungen', async () => {
    const { cloud, a, b } = await pair()
    expect(b.state()).toEqual(a.state())
    b.edit('expenses', 'e2', expense(20))
    a.edit('expenses', 'e1', { deletedAt: time() })
    await round(cloud, [b, a])
    expect(a.get('expenses', 'e2')?.amount).toBe(20)
    expect(b.get('expenses', 'e1')?.deletedAt).toBeTruthy()
    expect(a.state()).toEqual(b.state())
  })

  it('führt verschiedene Felder zusammen', async () => {
    const { cloud, a, b } = await pair()
    a.edit('expenses', 'e1', { amount: 11 })
    b.edit('expenses', 'e1', { notes: 'geändert' })
    await round(cloud, [a, b])
    for (const d of [a, b]) {
      expect(d.get('expenses', 'e1')).toMatchObject({ amount: 11, notes: 'geändert' })
      expect(d.conflicts.size).toBe(0)
    }
  })

  it('führt auch zusammen, wenn beide gleichzeitig hochgeladen haben', async () => {
    const { cloud, a, b } = await pair()
    a.edit('expenses', 'e1', { amount: 11 })
    b.edit('expenses', 'e1', { notes: 'geändert' })
    // b liest noch den alten Stand von a.
    const old = cloud.states.get('a')!
    await ok(a, cloud)
    const fresh = cloud.states.get('a')!
    cloud.states.set('a', old)
    await ok(b, cloud)
    cloud.states.set('a', fresh)
    await round(cloud, [a, b])
    expect(a.conflicts.size + b.conflicts.size).toBe(0)
    expect(a.get('expenses', 'e1')).toMatchObject({ amount: 11, notes: 'geändert' })
    expect(a.state()).toEqual(b.state())
  })

  it('behält bei Änderungen am selben Feld beide Fassungen und löst sie auf', async () => {
    const { cloud, a, b } = await pair()
    a.edit('expenses', 'e1', { amount: 11 })
    b.edit('expenses', 'e1', { amount: 12 })
    await round(cloud, [a, b])
    expect([a.get('expenses', 'e1')?.amount, b.get('expenses', 'e1')?.amount]).toEqual([11, 12])
    expect(a.conflicts.get('expenses/e1')?.others[0].data?.amount).toBe(12)
    expect(b.conflicts.get('expenses/e1')?.others[0].data?.amount).toBe(11)
    await a.apply(a.snapshot(), { ...resolve(a.snapshot(), 'expenses/e1', { keep: 'other', index: 0 }, time()), meta: {} })
    await round(cloud, [a, b])
    expect([a.get('expenses', 'e1')?.amount, b.get('expenses', 'e1')?.amount]).toEqual([12, 12])
    expect(a.conflicts.size + b.conflicts.size).toBe(0)
  })

  it('kann beide Fassungen behalten', async () => {
    const { cloud, a, b } = await pair()
    a.edit('expenses', 'e1', { amount: 11 })
    b.edit('expenses', 'e1', { amount: 12 })
    await round(cloud, [a, b])
    await b.apply(b.snapshot(), { ...resolve(b.snapshot(), 'expenses/e1', { keep: 'both', index: 0, newId: 'kopie' }, time()), meta: {} })
    await round(cloud, [b, a])
    for (const d of [a, b]) expect([d.get('expenses', 'e1')?.amount, d.get('expenses', 'kopie')?.amount]).toEqual([12, 11])
    expect(a.conflicts.size + b.conflicts.size).toBe(0)
  })

  it('behält die andere Fassung auch, wenn deren Datei verschwindet', async () => {
    const { cloud, a, b } = await pair()
    a.edit('expenses', 'e1', { amount: 11 })
    b.edit('expenses', 'e1', { amount: 12 })
    await ok(a, cloud)
    await ok(b, cloud)
    cloud.states.delete('a')
    b.edit('expenses', 'e1', { notes: 'x' })
    await ok(b, cloud)
    expect(b.conflicts.get('expenses/e1')?.others[0].data?.amount).toBe(11)
  })

  it.each(['weich', 'endgültig'])('macht aus Löschen (%s) gegen Ändern einen Konflikt', async (kind) => {
    const { cloud, a, b } = await pair()
    if (kind === 'weich') a.edit('expenses', 'e1', { deletedAt: time() })
    else a.remove('expenses', 'e1')
    b.edit('expenses', 'e1', { amount: 99 })
    await round(cloud, [a, b])
    expect(b.get('expenses', 'e1')?.amount).toBe(99)
    expect(a.conflicts.size).toBe(1)
    expect(b.conflicts.size).toBe(1)
  })

  it('übernimmt höhere Kilometerstände beider Seiten ohne Konflikt, eine Korrektur nach unten nicht', async () => {
    const { cloud, a, b } = await pair()
    a.edit('vehicle', 'vehicle', { currentKm: 1200, kmDate: '2026-03-01', kmLog: [{ date: '2026-03-01', km: 1200 }] })
    b.edit('vehicle', 'vehicle', { currentKm: 1100, kmDate: '2026-02-01', kmLog: [{ date: '2026-02-01', km: 1100 }] })
    await round(cloud, [a, b])
    for (const d of [a, b]) expect(d.get('vehicle', 'vehicle')).toMatchObject({ currentKm: 1200, kmLog: [{ km: 1100 }, { km: 1200 }] })
    expect(a.conflicts.size + b.conflicts.size).toBe(0)
    a.edit('vehicle', 'vehicle', { currentKm: 900 })
    b.edit('vehicle', 'vehicle', { currentKm: 1300 })
    await round(cloud, [a, b])
    expect(a.conflicts.size).toBe(1)
  })

  it('vereinigt Verknüpfungen eines Dokuments', async () => {
    const { cloud, a, b } = await pair()
    a.edit('attachments', 'd', { name: 'r.pdf', mime: 'application/pdf', size: 1, links: [{ table: 'expenses', id: 'e1' }], linkIds: ['e1'] })
    a.files.set('d', 'data:application/pdf;base64,AA==')
    await round(cloud, [a, b])
    a.edit('attachments', 'd', { links: [] })
    b.edit('attachments', 'd', { links: [{ table: 'expenses', id: 'e1' }, { table: 'vehicle', id: 'vehicle' }] })
    await round(cloud, [a, b])
    for (const d of [a, b]) expect(d.get('attachments', 'd')).toMatchObject({ links: [{ table: 'vehicle', id: 'vehicle' }], linkIds: ['vehicle'] })
  })

  it('gleicht Gerätebezogenes nicht ab', async () => {
    const { cloud, a, b } = await pair()
    a.edit('settings', 'settings', { activeVehicleId: 'vehicle', lastBackup: '2026-02-02', accent: '#123456' })
    b.edit('settings', 'settings', { lastBackup: '2026-03-03' })
    await round(cloud, [a, b])
    expect(b.get('settings', 'settings')).toMatchObject({ accent: '#123456', lastBackup: '2026-03-03' })
    expect(b.get('settings', 'settings')?.activeVehicleId).toBeUndefined()
    expect(cloud.states.get('a')!.text).not.toMatch(/activeVehicleId|lastBackup|setupDone/)
  })

  it('schreibt ohne Änderung nichts', async () => {
    const { cloud, a, b } = await pair()
    await round(cloud, [a, b])
    const [writes, applied] = [cloud.log.length, a.applied + b.applied]
    const before = stable([...a.tracked])
    await round(cloud, [a, b], 3)
    expect(cloud.log.length).toBe(writes)
    expect(a.applied + b.applied).toBe(applied)
    expect(stable([...a.tracked])).toBe(before)
    expect(pendingCount(a.snapshot())).toBe(0)
  })
})

describe('Standardwerte und erstes Verbinden', () => {
  it('lässt unveränderte Startwerte eines neuen Geräts ohne Rückfrage verlieren', async () => {
    const { cloud } = await pair()
    const c = new Device('c')
    c.edit('settings', 'settings', { accent: '#000000' })
    await ok(c, cloud)
    expect(c.get('vehicle', 'vehicle')?.make).toBe('Test')
    expect(c.conflicts.size).toBe(0)
  })

  it('übernimmt eine bearbeitete Standardaufgabe gegenüber der unveränderten, auch in umgekehrter Reihenfolge', async () => {
    const cloud = new Cloud()
    const [a, b] = [new Device('a'), new Device('b')]
    await ok(a, cloud)
    b.edit('tasks', 't-battery', { lastDate: '2026-01-01' })
    await ok(b, cloud, { decision: 'merge' })
    await round(cloud, [a, b])
    expect(a.get('tasks', 't-battery')?.lastDate).toBe('2026-01-01')
    expect(a.conflicts.size + b.conflicts.size).toBe(0)
  })

  it('fragt, wenn beide Seiten eigene Daten haben, und verändert bis dahin nichts', async () => {
    const { cloud } = await pair()
    const c = new Device('c')
    c.edit('expenses', 'eigen', expense(5))
    const before = c.state()
    const writes = cloud.log.length
    expect(await sync(c, cloud)).toEqual({ status: 'decision', reason: 'first' })
    expect(await sync(c, cloud)).toEqual({ status: 'decision', reason: 'first' })
    expect(c.state()).toEqual(before)
    expect(cloud.log.length).toBe(writes)
    await ok(c, cloud, { decision: 'merge' })
    expect(c.get('expenses', 'e1')?.amount).toBe(10)
    expect(c.get('expenses', 'eigen')?.amount).toBe(5)
  })

  it('erkennt zwei verschiedene Autos unter derselben ID', async () => {
    const { a } = await pair()
    const c = new Device('c')
    c.edit('vehicle', 'vehicle', { make: 'Anders', model: 'Wagen' })
    const remote = versionMap([...a.tracked].map(([k, t]) => [k, t]))
    expect(vehicleClash(c.snapshot(), [remote])).toBe('different')
    c.edit('vehicle', 'vehicle', { make: 'Test', model: 'Auto' })
    expect(vehicleClash(c.snapshot(), [remote])).toBe('unknown')
    expect(vehicleClash(a.snapshot(), [remote])).toBeUndefined()
    expect(vehicleClash(new Device('d').snapshot(), [remote])).toBeUndefined()
  })

  it('Cloud übernehmen und Dieses Gerät', async () => {
    const { cloud, a, b } = await pair()
    const c = new Device('c')
    c.edit('expenses', 'eigen', expense(5))
    await sync(c, cloud)
    await ok(c, cloud, { decision: 'cloud' })
    expect(c.get('expenses', 'eigen')).toBeUndefined()
    expect(c.state()).toEqual(a.state())
    await round(cloud, [a, b, c])
    expect(a.get('expenses', 'eigen')).toBeUndefined()

    const d = new Device('d')
    d.edit('expenses', 'nur-d', expense(7))
    await sync(d, cloud)
    await ok(d, cloud, { decision: 'device' })
    await round(cloud, [a, b, d])
    expect(a.get('expenses', 'e1')).toBeUndefined()
    expect(a.get('expenses', 'nur-d')?.amount).toBe(7)
    expect(a.state()).toEqual(d.state())
  })
})

describe('Schutz vor Datenverlust', () => {
  const many = async () => {
    const { cloud, a, b } = await pair()
    for (let i = 0; i < 30; i++) a.edit('expenses', `m${i}`, expense(i))
    await round(cloud, [a, b])
    return { cloud, a, b }
  }

  it('übernimmt aus einer leeren oder unlesbaren Cloud nichts', async () => {
    const { cloud, a } = await pair()
    const before = a.state()
    for (const s of cloud.states.values()) s.text = '{kaputt'
    cloud.states.get('a')!.rev = 999
    a.restore(a.local)
    await expect(sync(a, cloud, { decision: 'cloud' })).rejects.toThrow('keine lesbaren Daten')
    expect(a.state()).toEqual(before)
  })

  it('gibt nach Datenverlust nichts weiter, sondern fragt', async () => {
    const { cloud, a, b } = await many()
    for (let i = 0; i < 20; i++) b.local.delete(`expenses/m${i}`)
    const writes = cloud.log.length
    expect(await sync(b, cloud)).toEqual({ status: 'decision', reason: 'missing' })
    expect(cloud.log.length).toBe(writes)
    await ok(b, cloud, { decision: 'merge' })
    await round(cloud, [a, b])
    expect(a.get('expenses', 'm3')?.amount).toBe(3)
    expect(b.get('expenses', 'm3')?.amount).toBe(3)
  })

  it('nimmt einen alten Stand nach dem Einspielen eines Backups nie als neuere Änderung', async () => {
    const { cloud, a, b } = await many()
    const backup = structuredClone(b.local)
    a.edit('expenses', 'e1', { amount: 500 })
    a.edit('expenses', 'neu', expense(1))
    await round(cloud, [a, b])
    b.restore(backup)
    const writes = cloud.log.length
    expect(await sync(b, cloud)).toEqual({ status: 'decision', reason: 'restore' })
    expect(cloud.log.length).toBe(writes)
    await ok(b, cloud, { decision: 'merge' })
    await ok(a, cloud)
    expect(a.get('expenses', 'e1')?.amount).toBe(500)
    expect(b.get('expenses', 'neu')?.amount).toBe(1)
    // Beide Fassungen bleiben zur Entscheidung.
    expect(b.get('expenses', 'e1')?.amount).toBe(10)
    expect(b.conflicts.get('expenses/e1')?.others.map((o) => o.data?.amount)).toContain(500)
  })

  it('leert bei einem leeren Backup weder Cloud noch andere Geräte', async () => {
    const { cloud, a, b } = await many()
    b.restore(new Device('leer').local)
    await sync(b, cloud)
    await ok(b, cloud, { decision: 'merge' })
    await round(cloud, [a, b])
    expect(a.get('expenses', 'm29')?.amount).toBe(29)
  })

  it('fragt auf anderen Geräten, bevor viele Einträge entfernt werden', async () => {
    const { cloud, a, b } = await many()
    for (let i = 0; i < 30; i++) a.remove('expenses', `m${i}`)
    await ok(a, cloud)
    expect(await sync(b, cloud)).toEqual({ status: 'decision', reason: 'incoming' })
    expect(b.get('expenses', 'm3')).toBeDefined()
    await ok(b, cloud, { decision: 'merge' })
    expect(b.get('expenses', 'm3')).toBeUndefined()
  })

  it('verliert nichts, wenn während des Abgleichs weitergearbeitet wird', async () => {
    const { cloud, a, b } = await pair()
    a.edit('expenses', 'e1', { amount: 11 })
    await ok(a, cloud)
    b.beforeApply = () => { b.beforeApply = undefined; b.edit('expenses', 'e1', { notes: 'während' }) }
    expect((await sync(b, cloud)).status).toBe('changed')
    await round(cloud, [b, a])
    expect(a.get('expenses', 'e1')).toMatchObject({ amount: 11, notes: 'während' })
  })

  it('erkennt ein kopiertes Browserprofil mit derselben Kennung', async () => {
    const { cloud, a } = await pair()
    const clone = new Device('a', { fresh: false })
    Object.assign(clone, { local: structuredClone(a.local), tracked: structuredClone(a.tracked), meta: structuredClone(a.meta) })
    a.edit('expenses', 'e1', { amount: 11 })
    await ok(a, cloud)
    clone.edit('expenses', 'e1', { amount: 12 })
    expect(await sync(clone, cloud)).toEqual({ status: 'decision', reason: 'missing' })
    await ok(clone, cloud, { decision: 'merge' })
    expect(clone.meta.deviceId).not.toBe('a')
    expect(clone.get('expenses', 'e1')?.amount).toBe(12)
    expect(clone.conflicts.get('expenses/e1')?.others[0].data?.amount).toBe(11)
  })
})

describe('Fahrzeug löschen', () => {
  async function twoCars() {
    const { cloud, a, b, c } = await pair(['a', 'b', 'c'])
    a.edit('vehicle', 'v2', { make: 'Zweit' })
    a.edit('expenses', 'alt', expense(3, { vehicleId: 'v2' }))
    await round(cloud, [a, b, c])
    const drop = () => { a.remove('expenses', 'alt'); a.remove('vehicle', 'v2') }
    return { cloud, a, b, drop }
  }

  it('wirkt überall, wenn sonst nichts dazukam', async () => {
    const { cloud, a, b, drop } = await twoCars()
    drop()
    await round(cloud, [a, b])
    expect(b.get('vehicle', 'v2')).toBeUndefined()
    expect(b.get('expenses', 'alt')).toBeUndefined()
    expect(b.conflicts.size).toBe(0)
  })

  it.each([['der Löscher zuerst', ['a', 'b']], ['der andere zuerst', ['b', 'a']]])('stellt bei neuen Einträgen wieder her (%s)', async (_name, order) => {
    const { cloud, a, b, drop } = await twoCars()
    drop()
    b.edit('expenses', 'neu', expense(4, { vehicleId: 'v2' }))
    await round(cloud, order.map((n) => (n === 'a' ? a : b)))
    for (const d of [a, b]) {
      expect(d.get('vehicle', 'v2')?.make).toBe('Zweit')
      expect(d.get('expenses', 'neu')?.amount).toBe(4)
      expect(d.get('expenses', 'alt')?.amount).toBe(3)
    }
    expect([...a.conflicts, ...b.conflicts].some(([k, c]) => k === 'vehicle/v2' && c.revived)).toBe(true)
  })
})

describe('Dokumentinhalte', () => {
  const withDoc = (d: Device) => {
    d.edit('attachments', 'd', { name: 'r.pdf', mime: 'application/pdf', size: 1, links: [], linkIds: [] })
    d.files.set('d', 'data:application/pdf;base64,AA==')
  }

  it('lädt Inhalte vor den Angaben hoch und holt fehlende später nach', async () => {
    const { cloud, a, b } = await pair()
    withDoc(a)
    cloud.log = []
    await ok(a, cloud)
    expect(cloud.log).toEqual(['content:d', 'state:a'])
    cloud.fail = (op) => (op === 'readContent' ? new SyncError('retry', 'weg') : undefined)
    await expect(sync(b, cloud)).rejects.toThrow('weg')
    expect(b.meta.awaiting).toEqual(['d'])
    cloud.fail = undefined
    await ok(b, cloud)
    expect(b.files.get('d')).toBe('data:application/pdf;base64,AA==')
    expect(b.meta.awaiting).toEqual([])
  })

  it('schreibt die Angaben nicht, wenn der Inhalt nicht ankommt', async () => {
    const { cloud, a } = await pair()
    withDoc(a)
    const before = cloud.states.get('a')!.text
    cloud.fail = (op) => (op === 'writeContent' ? new SyncError('full', 'voll') : undefined)
    await expect(sync(a, cloud)).rejects.toThrow('voll')
    expect(cloud.states.get('a')!.text).toBe(before)
    cloud.fail = undefined
    await ok(a, cloud)
    expect(cloud.contents.has('d')).toBe(true)
    expect(cloud.states.get('a')!.text).toContain('r.pdf')
  })

  it('holt nach einem Abbruch beim Hochladen alles nach', async () => {
    const { cloud, a, b } = await pair()
    a.edit('expenses', 'spät', expense(8))
    cloud.fail = (op) => (op === 'writeState' ? new SyncError('retry', 'Abbruch') : undefined)
    await expect(sync(a, cloud)).rejects.toThrow('Abbruch')
    cloud.fail = undefined
    await round(cloud, [a, b])
    expect(b.get('expenses', 'spät')?.amount).toBe(8)
  })
})

describe('Fremde Dateien', () => {
  const file = async () => (await pair()).cloud.states.get('a')!.text

  it('hält bei neuerem Format an und schreibt nichts', async () => {
    const { cloud, a, b } = await pair()
    a.edit('expenses', 'e9', expense(9))
    await ok(a, cloud)
    cloud.states.set('a', { text: JSON.stringify({ ...JSON.parse(cloud.states.get('a')!.text), format: 2 }), rev: ++cloud.rev })
    b.edit('expenses', 'b1', expense(2))
    const [writes, before] = [cloud.log.length, b.state()]
    expect(await sync(b, cloud)).toEqual({ status: 'newer' })
    expect(cloud.log.length).toBe(writes)
    expect(b.state()).toEqual(before)
    expect(() => parseFile(cloud.states.get('a')!.text)).toThrow(NewerFormat)
  })

  it('meldet und überspringt beschädigte Dateien', async () => {
    const { cloud, b } = await pair()
    cloud.states.set('x', { text: '{kaputt', rev: ++cloud.rev })
    b.edit('expenses', 'b1', expense(2))
    await ok(b, cloud)
    expect(b.meta.notes?.[0]).toContain('beschädigt')
    expect(b.get('expenses', 'e1')?.amount).toBe(10)
  })

  it('prüft mit dem Schema der Backups und entfernt unsichere Links', async () => {
    const json = JSON.parse(await file())
    const row = json.records.find((r: { id: string }) => r.id === 'e1')
    row.data.amount = 'viel'
    expect(() => parseFile(JSON.stringify(json))).toThrow(Damaged)
    row.data.amount = 1
    json.records.push({ t: 'modifications', id: 'm', vv: { a: 1 }, data: { ...rec('m'), title: 'x', category: 'Optik', status: 'Geplant', link: 'javascript:alert(1)' } })
    expect(parseFile(JSON.stringify(json)).records.get('modifications/m')?.data).not.toHaveProperty('link')
    json.records.push({ t: 'geheim', id: 'x', vv: { a: 1 }, data: null })
    expect(() => parseFile(JSON.stringify(json))).toThrow(NewerFormat)
    expect(() => parseFile('{"app":"service-garage","version":1}')).toThrow('keine Abgleichdatei')
  })

  it('liest die eigene Datei wieder ein', async () => {
    const { a } = await pair()
    const text = buildFile({ device: { id: 'a', name: 'A' }, names: {}, tracked: a.tracked, withContent: new Set(), files: { d: 'data:,x' }, writtenAt: time() })
    const parsed = parseFile(text)
    expect(parsed.records.size).toBe(a.tracked.size)
    expect(parsed.files.get('d')).toBe('data:,x')
  })
})

describe('Drei Geräte, zufällige Abläufe', () => {
  const random = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647

  it.each(Array.from({ length: 60 }, (_, i) => i + 1))('Ablauf %i endet auf allen Geräten gleich', async (seed) => {
    const next = random(seed)
    const pick = <T,>(list: T[]) => list[Math.floor(next() * list.length)]
    const { cloud, a, b, c } = await pair(['a', 'b', 'c'])
    const devices = [a, b, c!]
    const created = new Set(['e1'])
    const deleted = new Set<string>()
    for (let step = 0; step < 40; step++) {
      const d = pick(devices)
      const existing = [...created].filter((id) => d.get('expenses', id))
      const action = pick(['add', 'amount', 'notes', 'delete', 'sync', 'sync', 'sync'])
      if (action === 'add') { const id = `r${step}`; created.add(id); d.edit('expenses', id, expense(step)) }
      else if (action === 'sync') await ok(d, cloud)
      else if (existing.length) {
        const id = pick(existing)
        if (action === 'delete') { deleted.add(id); d.edit('expenses', id, { deletedAt: time() }) }
        else d.edit('expenses', id, action === 'amount' ? { amount: Math.floor(next() * 100) } : { notes: `n${step}` })
      }
    }
    // Abgleichen und Konflikte entscheiden, bis Ruhe ist.
    for (let i = 0; i < 12; i++) {
      await round(cloud, devices, 2)
      const open = devices.find((d) => d.conflicts.size)
      if (!open) break
      const key = [...open.conflicts.keys()][0]
      await open.apply(open.snapshot(), { ...resolve(open.snapshot(), key, { keep: 'mine' }, time()), meta: {} })
    }
    await round(cloud, devices, 2)
    expect(devices.map((d) => d.conflicts.size)).toEqual([0, 0, 0])
    expect(b.state()).toEqual(a.state())
    expect(c!.state()).toEqual(a.state())
    // Nichts Angelegtes verschwindet.
    for (const id of created) expect(a.get('expenses', id), id).toBeDefined()
  })

  it('führt Änderungen an verschiedenen Datensätzen in jeder Reihenfolge ohne Konflikt zusammen', async () => {
    const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
    const results = []
    for (const order of orders) {
      const { cloud, a, b, c } = await pair(['a', 'b', 'c'])
      const devices = [a, b, c!]
      devices.forEach((d, i) => d.edit('expenses', `neu${i}`, expense(i)))
      a.edit('expenses', 'e1', { amount: 42 })
      b.edit('expenses', 'e1', { notes: 'b' })
      c!.edit('expenses', 'e1', { km: 77 })
      await round(cloud, order.map((i) => devices[i]), 3)
      expect(devices.map((d) => d.conflicts.size)).toEqual([0, 0, 0])
      expect(b.state()).toEqual(a.state())
      expect(c!.state()).toEqual(a.state())
      expect(a.get('expenses', 'e1')).toMatchObject({ amount: 42, notes: 'b', km: 77 })
      results.push(a.state().filter((s) => s.startsWith('expenses')))
    }
    for (const r of results) expect(r).toEqual(results[0])
  })
})
