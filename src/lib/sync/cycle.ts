/** Ein Abgleichlauf. Datenbank und Cloud kommen von außen, damit der Ablauf testbar bleibt. */
import { isFresh, looksDamaged, reconcile, removesMuch, tableOf, idOf, type Conflict, type Key, type Rec, type Result, type State, type Tracked } from './engine'
import { buildFile, Damaged, NewerFormat, parseFile, type SyncFile } from './format'
import { SyncError, type Listing, type Provider } from './provider'

/** Warum der Nutzer entscheiden muss, bevor weiter abgeglichen wird. */
export type Reason = 'first' | 'restore' | 'missing' | 'incoming'
export type Decision = 'merge' | 'cloud' | 'device'

export interface Meta {
  id: 'sync'
  deviceId: string
  deviceName: string
  provider?: 'google'
  folderId?: string
  /** Mindestens ein Abgleich mit dieser Cloud ist gelungen. */
  joined?: boolean
  decision?: Reason
  /** Steigt beim Einspielen eines Backups; ein laufender Abgleich verwirft dann sein Ergebnis. */
  epoch: number
  lastSync?: string
  /** Stand und Prüfsumme der eigenen Datei in der Cloud. */
  ownRev?: string
  ownHash?: string
  /** Ohne Zeitstempel, um unnötiges Schreiben zu vermeiden. */
  ownContent?: string
  pendingHash?: string
  seen: Record<string, { rev: string; name: string; writtenAt: string }>
  names: Record<string, string>
  /** Dokumente, deren Inhalt noch geladen wird. */
  awaiting: string[]
  /** Hinweise zum letzten Lauf, etwa beschädigte Dateien. */
  notes?: string[]
}

export interface Snapshot extends State {
  meta: Meta
  /** IDs der lokal vorhandenen Dateiinhalte. */
  files: Set<string>
}

export interface Store {
  load(): Promise<Snapshot>
  /** Übernimmt alles in einer Transaktion. `false`, wenn sich seit `load` etwas geändert hat. */
  apply(from: Snapshot, next: Applied): Promise<boolean | 'busy'>
  patch(patch: Partial<Meta>): Promise<void>
  readFile(id: string): Promise<string | undefined>
  /** Speichert nur, wenn es das Dokument noch gibt. */
  writeFile(id: string, dataUrl: string): Promise<void>
}

export interface Applied {
  tracked: Map<Key, Tracked>
  conflicts: Map<Key, Conflict>
  writes: Map<Key, Rec | null>
  meta: Partial<Meta>
}

export interface Env {
  now(): string
  newId(): string
}

export type Outcome =
  | { status: 'ok'; uploaded: boolean }
  | { status: 'decision'; reason: Reason }
  | { status: 'newer' | 'changed' | 'busy' }

export interface Options {
  decision?: Decision
  /** Beim ersten Zusammenführen: Das erste Fahrzeug wurde bereits geprüft. */
  confirmed?: boolean
}

export async function hash(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Liest die Stände der anderen Geräte. Beschädigte werden gemeldet und übersprungen. */
export async function readRemotes(provider: Provider, listing: Listing, self: string) {
  const files: { device: string; rev: string; file: SyncFile }[] = []
  const damaged: string[] = []
  for (const [device, rev] of listing.states) {
    if (device === self) continue
    const source = await provider.readState(device)
    try {
      files.push({ device, rev, file: parseFile(source) })
    } catch (err) {
      if (!(err instanceof Damaged)) throw err
      damaged.push(`Gerät ${device.slice(0, 8)}: ${err.message} Die Datei wurde übersprungen.`)
    }
  }
  return { files, damaged }
}

const livingDocs = (state: { tracked: Map<Key, Tracked> }) => [...state.tracked.values()].filter((t) => tableOf(t.key) === 'attachments' && t.data).map((t) => idOf(t.key))

export async function runSync(store: Store, provider: Provider, env: Env, options: Options = {}): Promise<Outcome> {
  try {
    return await cycle(store, provider, env, options)
  } catch (err) {
    if (err instanceof NewerFormat) return { status: 'newer' }
    throw err
  }
}

async function cycle(store: Store, provider: Provider, env: Env, { decision, confirmed }: Options): Promise<Outcome> {
  let snap = await store.load()
  let meta = snap.meta
  const reason = meta.decision
  if (reason && !decision) return { status: 'decision', reason }

  const folder = await provider.open(meta.folderId)
  // Anderes Konto oder gelöschter Ordner: wie eine neue Verbindung behandeln.
  await store.patch({ folderId: folder.folderId, ...(folder.moved ? { joined: false, seen: {}, ownRev: undefined, ownHash: undefined, ownContent: undefined } : {}) })
  snap = await store.load()
  meta = snap.meta
  const listing = await provider.list()
  const self = meta.deviceId
  const ask = async (why: Reason): Promise<Outcome> => {
    await store.patch({ decision: why })
    return { status: 'decision', reason: why }
  }

  // Hat jemand anderes unter unserer Kennung geschrieben (kopiertes oder zurückgesetztes Browserprofil)?
  const ownRev = listing.states.get(self)
  let foreignOwn = false
  if (ownRev && ownRev !== meta.ownRev) {
    const found = await hash(await provider.readState(self))
    if (found !== meta.ownHash && found !== meta.pendingHash) foreignOwn = true
    else await store.patch({ ownRev, ownHash: found })
    if (foreignOwn && !decision) return ask('missing')
    snap = await store.load()
    meta = snap.meta
  }

  // Nach Backup, Datenverlust oder bei „Cloud übernehmen“ gilt dieses Gerät als neu; die eigene
  // bisherige Datei zählt dann wie die eines anderen Geräts.
  const lost = reason === 'restore' || reason === 'missing' || foreignOwn
  const renew = Boolean(decision) && (decision === 'cloud' || lost)

  const others = [...listing.states].filter(([id]) => id !== self)
  const changed = Boolean(decision) || !meta.joined || foreignOwn || others.some(([id, rev]) => meta.seen[id]?.rev !== rev)
  const { files: remotes, damaged } = changed ? await readRemotes(provider, listing, renew ? '' : self) : { files: [], damaged: meta.notes ?? [] }

  if (!meta.joined && !decision && remotes.length) {
    if (!isFresh(snap.local)) return ask('first')
    // Ein leeres Gerät übernimmt den Stand der Cloud, es kann nichts verlieren.
    decision = 'cloud'
  }
  if (!decision && looksDamaged(snap)) return ask('missing')

  // Aus einer leeren oder unlesbaren Cloud wird nichts übernommen, sonst ginge hier alles verloren.
  if (decision === 'cloud' && !remotes.length) throw new SyncError('fatal', 'In der Cloud liegen keine lesbaren Daten. Bitte „Zusammenführen“ oder „Dieses Gerät“ wählen.')
  const state: State = {
    device: renew ? env.newId() : self,
    local: snap.local,
    tracked: renew && decision !== 'device' ? new Map() : snap.tracked,
    conflicts: renew && decision !== 'device' ? new Map() : snap.conflicts,
  }
  const result: Result = reconcile(state, remotes.map((r) => r.file.records), {
    now: env.now(),
    override: decision === 'device' ? 'device' : decision === 'cloud' ? 'cloud' : undefined,
  })
  if (!decision && !confirmed && removesMuch(snap, result)) return ask('incoming')

  const seen = { ...meta.seen }
  for (const r of remotes) seen[r.device] = { rev: r.rev, name: r.file.device.name, writtenAt: r.file.writtenAt }
  for (const id of Object.keys(seen)) if (!listing.states.has(id)) delete seen[id]
  const names = Object.assign({}, meta.names, ...remotes.map((r) => r.file.names), { [state.device]: meta.deviceName })
  const offered = new Set(remotes.flatMap((r) => [...r.file.withContent]))
  const awaiting = livingDocs(result).filter((id) => !snap.files.has(id) && (listing.contents.has(id) || offered.has(id) || meta.awaiting.includes(id)))

  const applied = await store.apply(snap, {
    ...result,
    meta: {
      deviceId: state.device, joined: true, decision: undefined, seen, names, awaiting, notes: damaged,
      ...(renew ? { ownRev: undefined, ownHash: undefined, ownContent: undefined, pendingHash: undefined } : {}),
    },
  })
  if (applied === 'busy') return { status: 'busy' }
  if (!applied) return { status: 'changed' }

  // Inhalte zuerst, damit kein Gerät auf fehlende Dateien verwiesen wird.
  const after = await store.load()
  const contents = new Set(listing.contents)
  for (const id of livingDocs(after)) {
    if (contents.has(id) || !after.files.has(id)) continue
    const dataUrl = await store.readFile(id)
    if (dataUrl === undefined) continue
    await provider.writeContent(id, dataUrl)
    contents.add(id)
  }

  const own = { device: { id: state.device, name: after.meta.deviceName }, names: after.meta.names, tracked: after.tracked, withContent: contents }
  const fingerprint = await hash(buildFile({ ...own, writtenAt: '' }))
  const upload = fingerprint !== after.meta.ownContent || !listing.states.has(state.device)
  if (upload) {
    const body = buildFile({ ...own, writtenAt: env.now() })
    const sent = await hash(body)
    // Vorher merken: Bricht die Antwort ab, erkennt der nächste Lauf die eigene Datei wieder.
    await store.patch({ pendingHash: sent })
    const rev = await provider.writeState(state.device, body)
    await store.patch({ ownRev: rev, ownHash: sent, ownContent: fingerprint, pendingHash: undefined })
  }
  // Der alte Stand dieses Geräts ist nach dem Einspielen eines Backups überholt.
  if (renew && reason === 'restore' && !result.conflicts.size && listing.states.has(self)) await provider.removeState(self)

  for (const id of after.meta.awaiting) {
    if (!contents.has(id)) continue
    await store.writeFile(id, await provider.readContent(id))
  }
  await store.patch({ lastSync: env.now() })
  return { status: 'ok', uploaded: upload }
}
