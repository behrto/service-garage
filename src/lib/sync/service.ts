/** Der Dienst hinter der Oberfläche: Zeitplan, Status, Wiederholungen und alle Aktionen. */
import { liveQuery } from 'dexie'
import { db } from '../db'
import { vehicleLabel, FIRST_VEHICLE } from '../calc/vehicles'
import { download } from '../export'
import { today } from '../format'
import { deleteVehicle, renameVehicle } from '../repo'
import { readRemotes, runSync, type Decision, type Meta, type Options, type Outcome } from './cycle'
import { cars, idOf, looksDamaged, pendingCount, reconcile, resolve, summarize, tableOf, vehicleClash, type Car, type Choice, type Key, type Rec, type Summary, type Version } from './engine'
import { buildFile, parseFile, type SyncFile } from './format'
import type { Provider } from './provider'
import { SyncError } from './provider'
import { publish } from './status'
import { dexieStore, ensureMeta, loadSnapshot, newMeta } from './store'

export { subscribeSync, syncStatus } from './status'
export type { Decision, Meta, Reason } from './cycle'
export { canKeepBoth, content, idOf, keyOf } from './engine'
export type { Car, Choice, Rec, Summary } from './engine'

export const googleAvailable = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID)

let drive: typeof import('./google') | undefined
let provider: Provider | undefined
async function google() {
  drive ??= await import('./google')
  provider ??= drive.driveProvider()
  return drive
}

const env = { now: () => new Date().toISOString(), newId: () => crypto.randomUUID() }

// --- Nur ein Tab gleicht ab ---

const LOCK = 'service-garage-sync'
const LEASE = 'service-garage-sync-lease'

/** `wait: false` gibt sofort auf, wenn ein anderer Tab abgleicht. */
async function locked<T>(run: () => Promise<T>, wait = true): Promise<T | 'busy'> {
  if (navigator.locks) {
    return navigator.locks.request(LOCK, wait ? {} : { ifAvailable: true }, async (lock) => (lock ? run() : ('busy' as const)))
  }
  // Ohne Web Locks: befristeter Vermerk. Die Übernahme prüft zusätzlich in ihrer Transaktion.
  const owner = crypto.randomUUID()
  const held = () => {
    const [who, until] = (localStorage.getItem(LEASE) ?? '').split('|')
    return who !== owner && Number(until) > Date.now()
  }
  for (let tries = 0; held(); tries++) {
    if (!wait || tries > 60) return 'busy'
    await new Promise((r) => setTimeout(r, 500))
  }
  const renew = () => localStorage.setItem(LEASE, `${owner}|${Date.now() + 30_000}`)
  renew()
  const timer = setInterval(renew, 10_000)
  try {
    return await run()
  } finally {
    clearInterval(timer)
    localStorage.removeItem(LEASE)
  }
}

// --- Zeitplan ---

const DELAYS = [5, 15, 60, 300, 900]
let attempt = 0
let timer: ReturnType<typeof setTimeout> | undefined
let running = false
let again = false
let stopped: (() => void) | undefined

function schedule(ms: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), ms)
}

/** Ein Lauf mit Wiederholung, falls sich währenddessen lokal etwas ändert. */
async function once(options: Options): Promise<Outcome> {
  for (let tries = 0; ; tries++) {
    const outcome = await runSync(dexieStore, provider!, env, options)
    if (outcome.status !== 'changed' || tries >= 3) return outcome
  }
}

export async function syncNow(options: Options = {}): Promise<void> {
  // Eine Entscheidung darf nicht verloren gehen, nur weil gerade ein Lauf endet.
  if (running && options.decision) {
    await new Promise((r) => setTimeout(r, 300))
    return syncNow(options)
  }
  if (running) {
    again = true
    return
  }
  const meta = await db.syncMeta.get('sync')
  if (!meta?.provider) return
  if (meta.decision && !options.decision) return publish('decision', 'Vor dem nächsten Abgleich ist eine Entscheidung nötig.')
  if (!navigator.onLine) return publish('offline', 'Offline. Der Abgleich folgt, sobald wieder eine Verbindung besteht.')
  const g = await google()
  if (!g.hasToken()) return publish('auth', 'Bitte bei Google anmelden, um abzugleichen.')
  clearTimeout(timer)
  running = true
  publish('syncing', 'Abgleich läuft …')
  try {
    const outcome = await locked(() => once(options), Boolean(options.decision))
    if (outcome === 'busy') publish('idle', 'Ein anderer Tab gleicht gerade ab.')
    else if (outcome.status === 'busy') {
      publish('waiting', 'Der Abgleich wartet, bis das offene Formular geschlossen ist.')
      schedule(5000)
    } else if (outcome.status === 'changed') {
      publish('waiting', 'Während des Abgleichs wurde weitergearbeitet. Er wird gleich wiederholt.')
      schedule(5000)
    } else if (outcome.status === 'newer') publish('update', 'Die Daten in der Cloud stammen von einer neueren Version. Bitte die App neu laden, um sie zu aktualisieren. Bis dahin wird nichts geschrieben.')
    else if (outcome.status === 'decision') publish('decision', 'Vor dem nächsten Abgleich ist eine Entscheidung nötig.')
    else {
      attempt = 0
      publish('idle')
    }
  } catch (err) {
    fail(err)
  } finally {
    running = false
    if (again) {
      again = false
      schedule(1000)
    }
  }
}

function fail(err: unknown) {
  const kind = err instanceof SyncError ? err.kind : 'fatal'
  const message = (err as Error)?.message ?? String(err)
  if (kind === 'auth') return publish('auth', message)
  if (kind === 'full') return publish('full', message)
  if (kind === 'retry') {
    const wait = DELAYS[Math.min(attempt++, DELAYS.length - 1)]
    schedule(wait * 1000)
    return publish(navigator.onLine ? 'error' : 'offline', `${message} Neuer Versuch in ${wait < 60 ? `${wait} Sekunden` : `${wait / 60} Minuten`}.`)
  }
  publish('error', message)
}

/** Beobachtet Änderungen, Rückkehr in den Vordergrund und die Verbindung. */
export function start() {
  if (stopped) return
  const soon = () => { if (document.visibilityState === 'visible') schedule(500) }
  document.addEventListener('visibilitychange', soon)
  window.addEventListener('online', soon)
  let last = ''
  const watch = liveQuery(loadSnapshot).subscribe({
    next(snap) {
      const pending = pendingCount(snap)
      const mark = `${pending}:${[...snap.local.values()].map((r) => r.updatedAt).sort().at(-1)}`
      // Nach Fehlern mit Wartezeit nicht bei jeder Änderung neu anfragen.
      if (mark !== last && pending && !attempt) schedule(3000)
      last = mark
    },
    error: console.error,
  })
  stopped = () => {
    watch.unsubscribe()
    document.removeEventListener('visibilitychange', soon)
    window.removeEventListener('online', soon)
    clearTimeout(timer)
  }
  void syncNow()
}

export function stop() {
  stopped?.()
  stopped = undefined
  clearTimeout(timer)
}

// --- Anmeldung und Verbindung ---

/** Aus einem Klick heraus aufrufen. */
export async function connect() {
  const g = drive ?? (await google())
  await g.signIn()
  await ensureMeta()
  await dexieStore.patch({ provider: 'google' })
  attempt = 0
  start()
  await syncNow()
}

/** Lädt nur den eigenen Programmteil vor, damit der Klick die Anmeldung direkt öffnen kann. */
export const prepare = async () => { if (googleAvailable) await google() }

const DISCONNECTED: Partial<Meta> = { provider: undefined, folderId: undefined, joined: false, decision: undefined, seen: {}, ownRev: undefined, ownHash: undefined, ownContent: undefined, pendingHash: undefined, awaiting: [], notes: [], lastSync: undefined }

async function forget() {
  stop()
  await locked(async () => {
    // Steht nach Backup oder Datenverlust noch eine Entscheidung aus, darf der alte Stand auch
    // nach erneutem Verbinden nicht als neuere Änderung gelten: Das Gerät beginnt von vorn.
    const meta = await db.syncMeta.get('sync')
    await db.transaction('rw', db.syncMeta, db.syncRecords, db.syncConflicts, async () => {
      if (meta?.decision === 'restore' || meta?.decision === 'missing') {
        await db.syncRecords.clear()
        await db.syncConflicts.clear()
        await dexieStore.patch({ deviceId: env.newId() })
      }
      await dexieStore.patch(DISCONNECTED)
    })
  })
  publish('idle')
}

/** Entzieht die Freigabe. Die Dateien in Google Drive und alle lokalen Daten bleiben. */
export async function disconnect(): Promise<{ revoked: boolean }> {
  const g = await google()
  let revoked = false
  try {
    if (!g.hasToken()) await g.signIn()
    await g.revoke()
    revoked = true
  } catch {
    g.forgetToken()
  }
  await forget()
  return { revoked }
}

/** Löscht die Dateien der App in Google Drive und trennt dieses Gerät. */
export async function deleteCloudData() {
  const g = await google()
  if (!g.hasToken()) await g.signIn()
  const done = await locked(async () => {
    await provider!.open(undefined)
    await provider!.clear()
  })
  if (done === 'busy') throw new Error('Gerade läuft ein Abgleich. Bitte gleich noch einmal versuchen.')
  await forget()
}

// --- Entscheidung vor dem Zusammenführen ---

export interface Preview {
  local: Car[]
  remote: Car[]
  clash?: 'different' | 'same' | 'unknown'
  damaged: string[]
  /** So viele Datensätze würde das Übernehmen hier entfernen. */
  removed?: number
}

function overview(remotes: Map<Key, Version>[], local: Map<Key, Rec>, clash: Preview['clash'], damaged: string[]): Preview {
  const theirs = new Map<Key, Rec>()
  for (const records of remotes) {
    for (const [key, v] of records) {
      const old = theirs.get(key)
      if (v.data && (!old || String(v.data.updatedAt) > String(old.updatedAt))) theirs.set(key, v.data)
    }
  }
  return { local: cars(local, vehicleLabel), remote: cars(theirs, vehicleLabel), clash, damaged }
}

export async function previewCloud(): Promise<Preview> {
  const g = await google()
  if (!g.hasToken()) await g.signIn()
  const meta = await ensureMeta()
  await provider!.open(meta.folderId)
  const listing = await provider!.list()
  const lost = meta.decision === 'restore' || meta.decision === 'missing'
  const { files, damaged } = await readRemotes(provider!, listing, lost ? '' : meta.deviceId)
  const snap = await loadSnapshot()
  const remotes = files.map((f) => f.file.records)
  // Nach einem Backup gibt es keine Vorgeschichte mehr; die Frage nach dem Auto stellt sich nur beim ersten Mal.
  const removed = meta.decision === 'incoming' ? summarize(snap, reconcile(snap, remotes, { now: env.now() })).removed : undefined
  return { ...overview(remotes, snap.local, meta.decision === 'first' ? vehicleClash(snap, remotes) : undefined, damaged), removed }
}

export async function decide(decision: Decision, { separateCar = false } = {}) {
  const g = await google()
  if (!g.hasToken()) await g.signIn()
  if (separateCar && decision === 'merge') await renameVehicle(FIRST_VEHICLE)
  await syncNow({ decision, confirmed: true })
}

// --- Abgleichdatei ---

/** Hält lokale Änderungen in den Versionen fest. */
async function commit() {
  for (let tries = 0; tries < 3; tries++) {
    const snap = await loadSnapshot()
    if (snap.meta.decision) throw new Error('Bitte zuerst unter „Geräte abgleichen“ entscheiden, wie weiter abgeglichen wird.')
    const damaged = looksDamaged(snap)
    // Mit Cloud entscheidet der Nutzer, wie es weitergeht.
    if (damaged && snap.meta.provider) {
      await dexieStore.patch({ decision: 'missing' })
      throw new Error('Auf diesem Gerät fehlen ungewöhnlich viele Datensätze. Bitte zuerst unter „Geräte abgleichen“ entscheiden.')
    }
    const state = damaged ? { ...snap, device: env.newId(), tracked: new Map(), conflicts: new Map() } : snap
    const result = reconcile(state, [], { now: env.now() })
    const done = await dexieStore.apply(snap, { ...result, meta: { deviceId: state.device } })
    if (done === true) return loadSnapshot()
    if (done === 'busy') throw new Error('Bitte zuerst das offene Formular schließen.')
  }
  throw new Error('Die Daten ändern sich gerade. Bitte noch einmal versuchen.')
}

export async function createSyncFile() {
  await ensureMeta()
  const snap = await locked(commit)
  if (snap === 'busy') throw new Error('Gerade läuft ein Abgleich. Bitte gleich noch einmal versuchen.')
  const files: Record<string, string> = {}
  for (const t of snap.tracked.values()) {
    if (tableOf(t.key) !== 'attachments' || !t.data) continue
    const dataUrl = await dexieStore.readFile(idOf(t.key))
    if (dataUrl !== undefined) files[idOf(t.key)] = dataUrl
  }
  const { deviceId, deviceName, names } = snap.meta
  const text = buildFile({ device: { id: deviceId, name: deviceName }, names, tracked: snap.tracked, withContent: new Set(Object.keys(files)), files, writtenAt: env.now() })
  return new File([text], `service-garage-abgleich-${today()}.json`, { type: 'application/json' })
}

/** Teilen, wenn das Gerät Dateien teilen kann, sonst herunterladen. */
export async function shareSyncFile(): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = await createSyncFile()
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled'
    }
  }
  download(file.name, file, file.type)
  return 'saved'
}

export interface Import extends Preview {
  file: SyncFile
  summary: Summary
}

export async function readSyncFile(source: File): Promise<Import> {
  const file = parseFile(await source.text())
  await ensureMeta()
  const snap = await loadSnapshot()
  if (snap.meta.decision) throw new Error('Bitte zuerst entscheiden, wie mit der Cloud weiter abgeglichen wird.')
  const clash = vehicleClash(snap, [file.records])
  return { ...overview([file.records], snap.local, clash, []), file, summary: summarize(snap, reconcile(snap, [file.records], { now: env.now() })) }
}

/** Führt zusammen, ersetzt nie. */
export async function applySyncFile({ file }: Import, { separateCar = false } = {}) {
  if (separateCar) await renameVehicle(FIRST_VEHICLE)
  const done = await locked(async () => {
    for (let tries = 0; tries < 3; tries++) {
      const before = await commit()
      const result = reconcile(before, [file.records], { now: env.now() })
      const docs = [...result.tracked.values()].filter((t) => tableOf(t.key) === 'attachments' && t.data).map((t) => idOf(t.key))
      const awaiting = docs.filter((id) => !before.files.has(id) && !file.files.has(id) && (file.withContent.has(id) || before.meta.awaiting.includes(id)))
      const applied = await dexieStore.apply(before, { ...result, meta: { names: { ...before.meta.names, ...file.names }, awaiting } })
      if (applied === 'busy') throw new Error('Bitte zuerst das offene Formular schließen.')
      if (!applied) continue
      const present = new Set((await loadSnapshot()).files)
      for (const id of docs) {
        const dataUrl = file.files.get(id)
        if (dataUrl !== undefined && !present.has(id)) await dexieStore.writeFile(id, dataUrl)
      }
      return result.conflicts.size
    }
    throw new Error('Die Daten ändern sich gerade. Bitte noch einmal versuchen.')
  })
  if (done === 'busy') throw new Error('Gerade läuft ein Abgleich. Bitte gleich noch einmal versuchen.')
  return done
}

// --- Konflikte ---

export async function resolveConflict(key: Key, choice: Choice | { keep: 'delete-vehicle' }) {
  const done = await locked(async () => {
    if (choice.keep === 'delete-vehicle') {
      await deleteVehicle(idOf(key))
      await db.syncConflicts.delete(key)
      return true
    }
    for (let tries = 0; tries < 3; tries++) {
      const snap = await loadSnapshot()
      const conflict = snap.conflicts.get(key)
      if (!conflict) return true
      const result = conflict.revived
        ? { tracked: snap.tracked, conflicts: new Map([...snap.conflicts].filter(([k]) => k !== key)), writes: new Map() }
        : resolve(snap, key, choice, env.now())
      const docs = [...result.writes].filter(([k, data]) => data && tableOf(k) === 'attachments').map(([k]) => idOf(k))
      const awaiting = [...new Set([...snap.meta.awaiting, ...docs.filter((id) => !snap.files.has(id))])]
      const applied = await dexieStore.apply(snap, { ...result, meta: { awaiting } })
      if (applied === 'busy') throw new Error('Bitte zuerst das offene Formular schließen.')
      if (!applied) continue
      // „Beide behalten“: Die Kopie eines Dokuments braucht ihren eigenen Inhalt.
      if (choice.keep === 'both' && tableOf(key) === 'attachments') {
        const dataUrl = await dexieStore.readFile(idOf(key))
        if (dataUrl !== undefined) await dexieStore.writeFile(choice.newId, dataUrl)
      }
      return true
    }
    throw new Error('Die Daten ändern sich gerade. Bitte noch einmal versuchen.')
  })
  if (done === 'busy') throw new Error('Gerade läuft ein Abgleich. Bitte gleich noch einmal versuchen.')
  void syncNow()
}

// --- Anzeige ---

export interface ConflictView {
  key: Key
  table: string
  revived: boolean
  mine: Version
  others: Version[]
}

export interface Overview {
  meta: Meta
  pending: number
  conflicts: ConflictView[]
  /** Für die Beschriftung von Verweisen. */
  records: Map<Key, Rec>
}

/** Alles, was die Oberfläche zeigt; in `useLiveQuery` verwenden. */
export async function loadOverview(): Promise<Overview> {
  const snap = await loadSnapshot()
  const stored = await db.syncMeta.get('sync')
  const meta = stored ?? { ...newMeta(), deviceId: '' }
  const conflicts = [...snap.conflicts.values()].map((c) => ({
    key: c.key, table: tableOf(c.key), revived: Boolean(c.revived),
    mine: { ...(snap.tracked.get(c.key) ?? { vv: {} }), data: snap.local.get(c.key) ?? null },
    others: c.others,
  }))
  return { meta, pending: stored ? pendingCount(snap) : 0, conflicts, records: snap.local }
}

export const renameDevice = async (name: string) => {
  await ensureMeta()
  await dexieStore.patch({ deviceName: name.trim().slice(0, 40) || newMeta().deviceName, ownContent: undefined })
  void syncNow()
}
