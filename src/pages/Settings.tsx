import { Download, FileSpreadsheet, Printer, Trash2 } from 'lucide-react'
import { snapshot, subscribe, startBackup, stopBackup, supported } from '../lib/autoBackup'
import { lazy, Suspense, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import { AccentPicker } from '../components/AccentPicker'
import { AppSettings } from '../components/AppSettings'
import { EntityForm } from '../components/EntityForm'
import { ImportButton } from '../components/ImportButton'
import { PageHeader } from '../components/ui'
import { useData } from '../hooks/useData'
import { db } from '../lib/db'
import { downloadBackup, downloadCsv, downloadXlsx, fileSuffix, sheets } from '../lib/export'
import { vehicleLabel } from '../lib/calc/vehicles'
import { fmtDate } from '../lib/format'
import { OPTIONAL_TILES } from '../lib/tileOrder'
import { patchSettings } from '../lib/repo'
import { clearDevice } from '../lib/reminderStore'

const SyncSection = lazy(() => import('../features/sync/SyncSection'))

export function Settings() {
  const auto = useSyncExternalStore(subscribe, snapshot)
  const data = useData()
  const [sensitive, setSensitive] = useState(false)
  const all = sheets(data, { sensitive })
  const [csv, setCsv] = useState('Wartung')
  const [busy, setBusy] = useState(false)

  async function wipe() {
    if (!window.confirm('Wirklich ALLE Daten in diesem Browser löschen? Das kann nicht rückgängig gemacht werden. Erstelle vorher ein Backup.\n\nDateien in Google Drive und Daten auf anderen Geräten bleiben erhalten.')) return
    stopBackup()
    // Kein Abgleich darf während des Löschens noch schreiben.
    ;(await import('../lib/sync/service')).stop()
    await db.delete()
    clearDevice()
    window.location.reload()
  }

  return (
    <>
      <PageHeader title="Einstellungen & Datenexport" />
      <div className="space-y-4">
        <section className="card">
          <h2 className="mb-3 font-semibold">Akzentfarbe</h2>
          <AccentPicker value={data.settings.accent} onChange={(accent) => patchSettings({ accent })} />
        </section>
        <section className="card">
          <h2 className="font-semibold">Erinnerungen</h2>
          <p className="mb-3 mt-1 text-sm text-muted">Standard-Vorwarnzeit. Einzelne Arten, Ruhezeit und Hinweise stellst du unter <Link to="/erinnerungen" className="underline">Erinnerungen</Link> ein.</p>
          <EntityForm passive
            fields={[{ key: 'soonKm', label: 'Vorwarnung in Kilometern', type: 'number', required: true }, { key: 'soonDays', label: 'Vorwarnung in Tagen', type: 'number', required: true }]}
            initial={data.settings}
            onSubmit={({ soonKm, soonDays }) => patchSettings({ soonKm, soonDays })}
          />
        </section>
        <section className="card">
          <h2 className="font-semibold">Profiltiefe</h2>
          <p className="mb-3 mt-1 text-sm text-muted">Gesetzlich gelten ganzjährig mindestens 1,6 mm im Hauptprofil (§ 36 Abs. 3 StVZO). Hier legst du fest, ab wann du selbst gewarnt werden möchtest.</p>
          <EntityForm passive
            fields={[{ key: 'treadSummer', label: 'Warnschwelle Sommerreifen (mm)', type: 'number', required: true, min: 1.6 }, { key: 'treadWinter', label: 'Warnschwelle Winter- und Ganzjahresreifen (mm)', type: 'number', required: true, min: 1.6 }]}
            initial={{ treadSummer: data.settings.treadSummer ?? 3, treadWinter: data.settings.treadWinter ?? 4 }}
            onSubmit={({ treadSummer, treadWinter }) => patchSettings({ treadSummer, treadWinter })}
          />
        </section>
        <section className="card">
          <h2 className="mb-3 font-semibold">Optionale Dashboard-Kacheln</h2>
          {Object.entries(OPTIONAL_TILES).map(([id, label]) => {
            const hidden = data.settings.hiddenTiles ?? []
            return (
              <label key={id} className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-(--accent)" checked={!hidden.includes(id)}
                  onChange={(e) => patchSettings({ hiddenTiles: e.target.checked ? hidden.filter((h) => h !== id) : [...hidden, id] })} />
                {label}
              </label>
            )
          })}
        </section>
        <AppSettings />
        <Suspense fallback={<section className="card text-sm text-muted">Lade …</section>}>
          <SyncSection />
        </Suspense>
        <section className="card">
          <h2 className="font-semibold">Backup & Wiederherstellung</h2>
          <p className="mb-3 mt-1 text-sm text-muted">Enthält alle Daten inklusive Anhängen. Letzter manueller Export: {fmtDate(data.settings.lastBackup)}</p>
          <div className="flex flex-wrap items-start gap-2">
            <button className="btn btn-primary" onClick={downloadBackup}><Download size={16} /> JSON-Backup speichern</button>
            <ImportButton />
          </div>
          <h3 className="mt-4 font-semibold">Automatische Sicherung</h3>
          <p className="my-2 text-sm text-muted">{supported
            ? 'Wähle eine neue JSON-Datei außerhalb des Projekts. Jede Änderung überschreibt diese Datei, solange der Tab geöffnet bleibt. Nach einem Neuladen erneut aktivieren.'
            : 'In diesem Browser bitte manuell sichern. Für automatische Sicherungen am Computer Chrome oder Edge verwenden.'}</p>
          {supported && <button className="btn" onClick={auto.active ? stopBackup : startBackup}>
            {auto.active ? 'Sicherung beenden' : 'Neue Sicherungsdatei wählen'}
          </button>}
          <p role="status" className="mt-2 break-all text-sm">{auto.message}</p>
        </section>
        <section className="card">
          <h2 className="mb-3 font-semibold">Export</h2>
          {(data.vehicles?.length ?? 0) > 1 && <p className="mb-3 text-sm text-muted">Excel, CSV und Druckansicht enthalten nur das gewählte Fahrzeug: {vehicleLabel(data.vehicle)}. Das JSON-Backup enthält alle.</p>}
          <label className="mb-3 flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
            <input type="checkbox" className="size-4 shrink-0 accent-(--accent)" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} />
            Kennzeichen und FIN in Excel und CSV mit ausgeben
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button className="btn" disabled={busy} onClick={async () => {
              setBusy(true)
              try { await downloadXlsx(all, fileSuffix(data)) } catch (e) { window.alert(`Excel-Export fehlgeschlagen: ${(e as Error).message}`) } finally { setBusy(false) }
            }}><FileSpreadsheet size={16} /> {busy ? 'Erstelle …' : 'Excel (.xlsx)'}</button>
            <Link to="/bericht" className="btn"><Printer size={16} /> Druckansicht / PDF</Link>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select className="input max-w-60" value={csv} onChange={(e) => setCsv(e.target.value)} aria-label="Tabelle für CSV">
              {all.map((s) => <option key={s.name}>{s.name}</option>)}
            </select>
            <button className="btn" onClick={() => downloadCsv(all.find((s) => s.name === csv)!, fileSuffix(data))}><Download size={16} /> CSV speichern</button>
          </div>
        </section>
        <section className="card border-red-400/30">
          <h2 className="mb-3 font-semibold">Zurücksetzen</h2>
          <button className="btn" onClick={wipe}><Trash2 size={16} /> Alle Daten löschen</button>
        </section>
        <p className="text-sm"><Link to="/datenschutz" className="inline-flex min-h-11 items-center underline">Datenschutz</Link></p>
      </div>
    </>
  )
}
