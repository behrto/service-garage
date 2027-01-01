/** Der lokale Speicher für den Abgleich in IndexedDB. */
import { db, TABLE_NAMES } from '../db'
import type { Applied, Meta, Snapshot, Store } from './cycle'
import { idOf, keyOf, stable, tableOf, type Key, type Rec } from './engine'
import { EDITING_LOCK } from './status'

const dataTables = () => TABLE_NAMES.map((t) => db.table(t))
const syncTables = () => [db.syncMeta, db.syncRecords, db.syncConflicts]

/** Name ohne persönliche Angaben, aus dem Gerätetyp abgeleitet. */
function guessName() {
  const ua = navigator.userAgent
  const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android-Gerät' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows-PC' : 'Computer'
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Browser'
  return `${device} (${browser})`
}

export const newMeta = (): Meta => ({ id: 'sync', deviceId: crypto.randomUUID(), deviceName: guessName(), epoch: 0, seen: {}, names: {}, awaiting: [] })

export const ensureMeta = () =>
  db.transaction('rw', db.syncMeta, async () => {
    const old = await db.syncMeta.get('sync')
    if (old) return old
    const meta = newMeta()
    await db.syncMeta.add(meta)
    return meta
  })

async function read(): Promise<Snapshot> {
  const local = new Map<Key, Rec>()
  for (const table of TABLE_NAMES) for (const r of (await db.table(table).toArray()) as Rec[]) local.set(keyOf(table, r.id), r)
  const meta = (await db.syncMeta.get('sync')) ?? newMeta()
  return {
    meta,
    device: meta.deviceId,
    local,
    tracked: new Map((await db.syncRecords.toArray()).map((t) => [t.key, t])),
    conflicts: new Map((await db.syncConflicts.toArray()).map((c) => [c.key, c])),
    files: new Set((await db.files.toCollection().primaryKeys()) as string[]),
  }
}

export const loadSnapshot = () => db.transaction('r', [...dataTables(), db.files, ...syncTables()], read)

const fingerprint = (s: Snapshot) => stable([[...s.local], [...s.tracked], [...s.conflicts], s.meta.epoch, s.meta.deviceId, s.meta.decision, s.meta.provider])

const unlessEditing = <T>(run: () => Promise<T>): Promise<T | 'busy'> =>
  navigator.locks ? navigator.locks.request(EDITING_LOCK, { ifAvailable: true }, async (lock) => (lock ? run() : ('busy' as const))) : run()

/** Schreibt nur, was sich wirklich unterscheidet. */
async function write(from: Snapshot, { tracked, conflicts, writes, meta }: Applied) {
  for (const [key, data] of writes) {
    const table = tableOf(key)
    if (data) await db.table(table).put(data)
    else {
      await db.table(table).delete(idOf(key))
      if (table === 'attachments') await db.files.delete(idOf(key))
    }
  }
  for (const [table, before, next] of [[db.syncRecords, from.tracked, tracked], [db.syncConflicts, from.conflicts, conflicts]] as const) {
    const changed = [...next.values()].filter((v) => stable(v) !== stable(before.get(v.key)))
    if (changed.length) await (table as typeof db.syncRecords).bulkPut(changed as never)
    const gone = [...before.keys()].filter((k) => !next.has(k))
    if (gone.length) await table.bulkDelete(gone)
  }
  const old = (await db.syncMeta.get('sync')) ?? from.meta
  const merged = { ...old, ...meta }
  if (stable(merged) !== stable(old)) await db.syncMeta.put(merged)
}

export const dexieStore: Store = {
  load: loadSnapshot,
  apply: (from, next) =>
    unlessEditing(() =>
      db.transaction('rw', [...dataTables(), db.files, ...syncTables()], async () => {
        if (fingerprint(await read()) !== fingerprint(from)) return false
        await write(from, next)
        return true
      })),
  patch: (patch) =>
    db.transaction('rw', db.syncMeta, async () => {
      const old = (await db.syncMeta.get('sync')) ?? newMeta()
      if (stable({ ...old, ...patch }) !== stable(old)) await db.syncMeta.put({ ...old, ...patch })
    }),
  readFile: async (id) => (await db.files.get(id))?.dataUrl,
  writeFile: (id, dataUrl) =>
    db.transaction('rw', db.attachments, db.files, db.syncMeta, async () => {
      if (await db.attachments.get(id)) await db.files.put({ id, dataUrl })
      const meta = await db.syncMeta.get('sync')
      if (meta?.awaiting.includes(id)) await db.syncMeta.put({ ...meta, awaiting: meta.awaiting.filter((x) => x !== id) })
    }),
}
