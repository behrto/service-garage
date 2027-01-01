import { useLiveQuery } from 'dexie-react-hooks'
import { FileUp, RefreshCw, Share2 } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { Modal } from '../../components/ui'
import { applySyncFile, connect, deleteCloudData, disconnect, googleAvailable, loadOverview, prepare, readSyncFile, renameDevice, shareSyncFile, subscribeSync, syncNow, syncStatus, type Import, type Overview } from '../../lib/sync/service'
import { Conflicts } from './Conflicts'
import { CarQuestion, DecisionPanel } from './Decision'

const stamp = (at?: string) => (at ? new Date(at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : 'noch nie')
const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent)

function Devices({ meta }: { meta: Overview['meta'] }) {
  const [name, setName] = useState<string>()
  return (
    <div>
      <h4 className="text-sm font-semibold">Geräte</h4>
      <form className="mt-1 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void renameDevice(name ?? meta.deviceName).then(() => setName(undefined)) }}>
        <label className="min-w-0 flex-1 text-xs text-muted">Name dieses Geräts
          <input className="input mt-1" maxLength={40} value={name ?? meta.deviceName} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="btn" disabled={name === undefined || name === meta.deviceName}>Speichern</button>
      </form>
      <ul className="mt-2 text-sm">
        {Object.entries(meta.seen).filter(([id]) => id !== meta.deviceId).map(([id, d]) => <li key={id} className="break-words">{d.name} <span className="text-muted">· zuletzt geschrieben {stamp(d.writtenAt)}</span></li>)}
      </ul>
    </div>
  )
}

function Google({ overview }: { overview: Overview }) {
  const { phase, message } = useSyncExternalStore(subscribeSync, syncStatus)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const { meta, pending } = overview
  const connected = meta.provider === 'google'

  // Das Programmteil lädt vorab, damit der Klick das Anmeldefenster direkt öffnen kann. Google selbst wird nicht angefragt.
  useEffect(() => { void prepare() }, [])

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true)
    setNote('')
    try {
      await task()
    } catch (err) {
      setNote((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <h3 className="font-semibold">Google Drive</h3>
      {!connected ? (
        <>
          <p className="text-sm text-muted">Gleicht deine Geräte über deinen eigenen Google-Speicher ab, im Ordner „Service Garage“. Die App sieht dort nur ihre eigenen Dateien. Details unter <Link to="/datenschutz" className="underline">Datenschutz</Link>.</p>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run(connect)}>Mit Google Drive verbinden</button>
        </>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Letzter Abgleich</dt><dd>{stamp(meta.lastSync)}</dd>
            <dt className="text-muted">Wartende Änderungen</dt><dd>{pending}</dd>
          </dl>
          <p role="status" className="text-sm">{message}</p>
          {meta.notes?.map((n) => <p key={n} className="break-words text-sm text-amber-300">{n}</p>)}
          {!!meta.awaiting.length && <p className="text-sm text-muted">{meta.awaiting.length} Dokumentinhalt(e) werden noch geladen.</p>}
          {meta.decision && <DecisionPanel reason={meta.decision} />}
          <div className="flex flex-wrap gap-2">
            {phase === 'auth'
              ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run(connect)}>Erneut bei Google anmelden</button>
              : <button type="button" className="btn" disabled={busy || phase === 'syncing' || Boolean(meta.decision)} onClick={() => void run(() => syncNow())}><RefreshCw size={16} /> Jetzt abgleichen</button>}
          </div>
          <Devices meta={meta} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" disabled={busy} onClick={() => {
              if (window.confirm('Google Drive trennen?\n\nDie App verliert die Freigabe. Die Dateien in Drive und alle Daten auf deinen Geräten bleiben. Auch andere Geräte müssen sich danach neu anmelden.')) {
                void run(async () => {
                  const { revoked } = await disconnect()
                  if (!revoked) window.alert('Getrennt. Die Freigabe konnte nicht automatisch entzogen werden. Du kannst das in deinem Google-Konto unter myaccount.google.com/permissions tun.')
                })
              }
            }}>Trennen</button>
            <button type="button" className="btn" disabled={busy} onClick={() => {
              if (window.confirm('Alle von der App in Google Drive abgelegten Dateien löschen?\n\nDie Daten auf diesem Gerät bleiben. Andere Geräte, die noch verbunden sind, laden ihre Daten wieder hoch; trenne sie deshalb zuerst.')) void run(deleteCloudData)
            }}>Cloud-Dateien löschen</button>
          </div>
        </>
      )}
      {note && <p role="alert" className="text-sm text-red-300">{note}</p>}
    </div>
  )
}

function SyncFiles() {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [found, setFound] = useState<Import>()
  const [separate, setSeparate] = useState<boolean>()

  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setNote('')
    setError('')
    try {
      await task()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Abgleichdatei</h3>
      <p className="text-sm text-muted">Für iCloud und jeden anderen Speicher, von Hand: Datei hier sichern, auf dem anderen Gerät laden, und bei Bedarf zurück. Laden führt zusammen und ersetzt nichts. Die Datei enthält deine Daten unverschlüsselt.</p>
      {apple && <p className="text-sm text-muted">Auf Apple-Geräten kannst du beim Teilen „In Dateien sichern“ wählen und die Datei in iCloud Drive ablegen. Ein automatischer Abgleich findet dabei nicht statt.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={busy} onClick={() => void run(async () => {
          const result = await shareSyncFile()
          if (result !== 'cancelled') setNote(result === 'shared' ? 'Abgleichdatei geteilt.' : 'Abgleichdatei gespeichert.')
        })}><Share2 size={16} /> Abgleichdatei sichern</button>
        <label className={`btn focus-within:border-accent ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          <FileUp size={16} /> Abgleichdatei laden
          <input type="file" accept=".json,application/json" className="sr-only" disabled={busy} onChange={(e) => {
            const input = e.currentTarget
            const file = input.files?.[0]
            input.value = ''
            if (file) void run(async () => {
              const next = await readSyncFile(file)
              setSeparate(next.clash === 'different' ? true : next.clash === 'same' ? false : undefined)
              setFound(next)
            })
          }} />
        </label>
      </div>
      <p role="status" className="text-sm">{note}</p>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {found && (
        <Modal title="Abgleichdatei zusammenführen" onClose={() => setFound(undefined)}>
          <div className="space-y-3 text-sm">
            <p className="break-words">Von „{found.file.device.name}“, Stand {stamp(found.file.writtenAt)}.</p>
            <ul className="list-disc pl-5">
              <li>Neue Datensätze: {found.summary.added}</li>
              <li>Geänderte Datensätze: {found.summary.changed}</li>
              <li>Hier entfernt, weil dort gelöscht: {found.summary.removed}</li>
              <li>Konflikte zum Entscheiden: {found.summary.conflicts}</li>
            </ul>
            {found.clash && <CarQuestion clash={found.clash} value={separate} onChange={setSeparate} />}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn" onClick={() => setFound(undefined)}>Abbrechen</button>
              <button type="button" className="btn btn-primary" disabled={busy || (Boolean(found.clash) && separate === undefined)} onClick={() => {
                if (separate && !window.confirm('Das erste Fahrzeug dieses Geräts erhält samt Einträgen eine neue Kennung und bleibt neben dem aus der Datei bestehen. Fortfahren?')) return
                const source = found
                setFound(undefined)
                // Erst wenn der Dialog zu ist, wird geschrieben.
                void run(async () => {
                  await new Promise((r) => setTimeout(r, 100))
                  const conflicts = await applySyncFile(source, { separateCar: separate })
                  setNote(conflicts ? `Zusammengeführt. ${conflicts} Konflikt(e) warten auf deine Entscheidung.` : 'Zusammengeführt.')
                })
              }}>Zusammenführen</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

export default function SyncSection() {
  const overview = useLiveQuery(loadOverview)
  return (
    <section className="card space-y-5" aria-labelledby="sync-title">
      <h2 id="sync-title" className="font-semibold">Geräte abgleichen</h2>
      {!overview ? <p className="text-sm text-muted">Lade …</p> : (
        <>
          <Conflicts overview={overview} />
          {googleAvailable && <Google overview={overview} />}
          <SyncFiles />
        </>
      )}
    </section>
  )
}
