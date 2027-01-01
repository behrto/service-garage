import { RefreshCw } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { install, installPrompt, isIos, isStandalone, subscribeInstall } from '../lib/install'
import { checkForUpdate, type CheckResult } from '../lib/update'

const RESULT: Record<CheckResult, string> = {
  available: 'Eine neue Version ist bereit. Du findest den Hinweis oben auf der Seite.',
  current: 'Du verwendest die aktuelle Version.',
  failed: 'Die Suche ist fehlgeschlagen. Bitte mit Internetverbindung erneut versuchen.',
  unsupported: 'Hier nicht verfügbar: Dieser Browser oder diese Ansicht läuft ohne Offline-Speicher.',
}

function Install() {
  const prompt = useSyncExternalStore(subscribeInstall, installPrompt)
  if (isStandalone()) return null
  return (
    <div className="mb-4 space-y-2 text-sm">
      <h3 className="font-semibold">Als App installieren</h3>
      {isIos() ? (
        <>
          <p>In Safari auf <strong>Teilen</strong> tippen und <strong>„Zum Home-Bildschirm“</strong> wählen (die Bezeichnung kann je nach iOS-Version leicht abweichen).</p>
          <p className="text-muted">Die App auf dem Home-Bildschirm hat einen eigenen Speicher, getrennt von Safari, und kann zunächst leer wirken. Sichere vorher ein JSON-Backup oder gleiche deine Daten ab und übernimm sie dort.</p>
        </>
      ) : prompt ? (
        <button type="button" className="btn btn-primary" onClick={() => void install()}>App installieren</button>
      ) : (
        <p className="text-muted">Android: im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen. iPhone und iPad: in Safari über Teilen → „Zum Home-Bildschirm“. Was angeboten wird, hängt vom Browser ab.</p>
      )}
    </div>
  )
}

export function AppSettings() {
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <section className="card">
      <h2 className="mb-3 font-semibold">App</h2>
      <Install />
      <p className="mb-3 text-sm text-muted">Nach dem ersten vollständigen Laden startet die App auch ohne Internet. Neue Versionen werden erst nach deiner Bestätigung übernommen.</p>
      <button type="button" className="btn" disabled={busy} onClick={async () => {
        setBusy(true)
        setResult('')
        setResult(RESULT[await checkForUpdate()])
        setBusy(false)
      }}><RefreshCw size={16} /> {busy ? 'Suche …' : 'Nach Updates suchen'}</button>
      <p role="status" className="mt-2 text-sm">{result}</p>
    </section>
  )
}
