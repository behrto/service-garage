import { Gauge } from 'lucide-react'
import { AccentPicker } from '../components/AccentPicker'
import { ImportButton } from '../components/ImportButton'
import { UpdateNotice } from '../components/UpdateNotice'
import { useData } from '../hooks/useData'
import { patchSettings } from '../lib/repo'

export function Setup() {
  const { settings } = useData()
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center p-4">
      <UpdateNotice />
      <div className="card space-y-6">
        <div>
          <div className="flex items-center gap-2 text-2xl font-bold"><Gauge className="text-accent-text" /> Service Garage</div>
          <p className="mt-2 text-sm text-muted">Dein digitales Fahrzeug- und Wartungsbuch. Alle Daten bleiben in diesem Browser.</p>
        </div>
        <section>
          <h2 className="mb-3 font-semibold">Wähle deine Akzentfarbe</h2>
          <AccentPicker value={settings.accent} onChange={(accent) => patchSettings({ accent })} />
          <div className="mt-4 rounded-xl border border-line bg-bg p-4">
            <p className="text-xs uppercase tracking-wider text-muted">Vorschau</p>
            <p className="mt-1 text-xl font-semibold text-accent-text">Nächster Ölwechsel</p>
            <div className="mt-2 h-2 rounded-full bg-raised"><div className="h-2 w-2/3 rounded-full bg-accent" /></div>
          </div>
          <p className="mt-2 text-xs text-muted">Du kannst die Farbe jederzeit in den Einstellungen ändern.</p>
        </section>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <ImportButton label="Vorhandenes Backup laden" />
          <button className="btn btn-primary" onClick={() => patchSettings({ setupDone: true })}>Neu starten</button>
        </div>
      </div>
    </main>
  )
}
