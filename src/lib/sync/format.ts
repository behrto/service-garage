/** Abgleichdatei: Aufbau, Prüfung fremder Dateien und Fehlerfälle. */
import { parseBackup } from '../backup'
import { TABLE_NAMES, type TableName } from '../db'
import { safeLink } from '../calc/modifications'
import { keyOf, tableOf, idOf, type Key, type Tracked, type Version, type VV } from './engine'

/** Bei Änderungen, die ältere Stände falsch lesen würden (auch neue Tabellen), erhöhen. */
export const FORMAT = 1

export interface SyncFile {
  device: { id: string; name: string }
  writtenAt: string
  names: Record<string, string>
  records: Map<Key, Version>
  /** Datensätze, deren Dateiinhalt das Gerät abgelegt hat. */
  withContent: Set<string>
  /** Nur in der Abgleichdatei von Hand. */
  files: Map<string, string>
}

export class NewerFormat extends Error {
  constructor() {
    super('Die Abgleichdaten stammen von einer neueren Version der App. Bitte zuerst die App aktualisieren (Seite neu laden).')
  }
}
export class Damaged extends Error {}

export function buildFile({ device, names, tracked, withContent, files, writtenAt }: {
  device: { id: string; name: string }
  names: Record<string, string>
  tracked: Map<Key, Tracked>
  withContent: Set<string>
  files?: Record<string, string>
  writtenAt: string
}) {
  const records = [...tracked.values()].sort((a, b) => (a.key < b.key ? -1 : 1)).map(({ key, vv, data, by, at }) => ({
    t: tableOf(key), id: idOf(key), vv, data, by, at, ...(tableOf(key) === 'attachments' && withContent.has(idOf(key)) ? { f: true } : {}),
  }))
  return JSON.stringify({ app: 'service-garage', kind: 'sync', format: FORMAT, writtenAt, device, names: { ...names, [device.id]: device.name }, records, ...(files ? { files } : {}) })
}

const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' ? v : undefined)
const isVV = (v: unknown): v is VV => isObject(v) && Object.keys(v).length > 0 && Object.values(v).every((n) => Number.isInteger(n) && (n as number) > 0)
const fail = (detail: string): never => { throw new Damaged(`Die Abgleichdatei ist beschädigt (${detail}).`) }

export function parseFile(source: string): SyncFile {
  let json: unknown
  try {
    json = JSON.parse(source)
  } catch {
    return fail('kein gültiges JSON')
  }
  if (!isObject(json) || json.app !== 'service-garage' || json.kind !== 'sync') throw new Damaged('Das ist keine Abgleichdatei von Service Garage.')
  if (typeof json.format === 'number' && json.format > FORMAT) throw new NewerFormat()
  if (json.format !== FORMAT) fail('unbekanntes Format')
  const device = json.device
  if (!isObject(device) || !text(device.id) || !Array.isArray(json.records)) return fail('Angaben fehlen')

  const records = new Map<Key, Version>()
  const withContent = new Set<string>()
  // Derselbe Prüfweg wie beim Backup.
  const data = Object.fromEntries(TABLE_NAMES.map((t) => [t, [] as unknown[]]))
  for (const row of json.records) {
    if (!isObject(row) || !text(row.t) || !text(row.id) || !isVV(row.vv)) return fail('Datensatz ohne Angaben')
    const table = row.t as TableName
    if (!TABLE_NAMES.includes(table)) throw new NewerFormat()
    const record = row.data
    if (record !== null && (!isObject(record) || record.id !== row.id)) return fail(`Datensatz in ${table}`)
    const key = keyOf(table, row.id as string)
    if (records.has(key)) fail('doppelter Datensatz')
    if (record) {
      const rec = record as Record<string, unknown>
      data[table].push(table === 'attachments' ? { ...rec, dataUrl: 'data:,' } : table === 'settings' ? { setupDone: true, ...rec } : rec)
      if (table === 'modifications') {
        rec.linkedIds ??= []
        // Nur http und https; alles andere wird nicht übernommen.
        if (rec.link !== undefined && !safeLink(String(rec.link))) delete rec.link
      }
      if (table === 'attachments') rec.links ??= []
    }
    records.set(key, { vv: row.vv as VV, data: record as Version['data'], by: text(row.by), at: text(row.at) })
    if (row.f === true) withContent.add(row.id as string)
  }
  try {
    parseBackup(JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '', data }))
  } catch (err) {
    fail((err as Error).message)
  }

  const files = new Map<string, string>()
  if (isObject(json.files)) {
    for (const [id, url] of Object.entries(json.files)) {
      if (typeof url !== 'string' || !url.startsWith('data:')) fail('Dateiinhalt')
      files.set(id, url as string)
    }
  }
  const names = isObject(json.names) ? Object.fromEntries(Object.entries(json.names).filter((e): e is [string, string] => typeof e[1] === 'string')) : {}
  return { device: { id: device.id as string, name: text(device.name) ?? 'Unbenanntes Gerät' }, writtenAt: text(json.writtenAt) ?? '', names, records, withContent, files }
}
