import { useSyncExternalStore } from 'react'
import { snapshot, subscribe } from '../lib/autoBackup'
import { applyUpdate, subscribeUpdate, updateState } from '../lib/update'

/** Hinweis auf eine neue Version. Aktualisiert wird erst nach Klick. */
export function UpdateNotice() {
  const { phase, message } = useSyncExternalStore(subscribeUpdate, updateState)
  const auto = useSyncExternalStore(subscribe, snapshot)
  if (phase === 'none') return null
  return (
    <div role="status" className="card no-print mb-4 flex flex-wrap items-center justify-between gap-2 border-accent py-3 text-sm">
      <div className="min-w-0">
        <p>{phase === 'reload' ? 'Die App wurde aktualisiert. Bitte diesen Tab neu laden.' : 'Eine neue Version ist bereit.'}</p>
        {auto.active && <p className="text-muted">Die automatische Sicherung muss danach neu aktiviert werden.</p>}
        {message && <p role="alert" className="text-amber-300">{message}</p>}
      </div>
      <button type="button" className="btn btn-primary" disabled={phase === 'applying'} onClick={() => void applyUpdate()}>
        {phase === 'applying' ? 'Aktualisiere …' : phase === 'reload' ? 'Neu laden' : 'Jetzt aktualisieren'}
      </button>
    </div>
  )
}
