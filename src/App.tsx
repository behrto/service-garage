import { lazy, Suspense, useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { DataContext, useLoadData } from './hooks/useData'
import { applyAccent } from './lib/theme'
import { createRawBackup } from './lib/backup'
import { assertKnownSchema, db } from './lib/db'
import { initVehicle, repairData } from './lib/repo'
import { download } from './lib/export'
import { initSync } from './lib/sync/status'
import { startNotifications } from './lib/notify'
import { applyUpdate } from './lib/update'
import { today } from './lib/format'
import { Fuel } from './pages/Fuel'
import { Care } from './pages/Care'
import { Dashboard } from './pages/Dashboard'
import { Maintenance } from './pages/Maintenance'
import { Report } from './pages/Report'
import { Settings } from './pages/Settings'
import { Setup } from './pages/Setup'
import { Tasks } from './pages/Tasks'
import { TiresBrakes } from './pages/TiresBrakes'
import { VehiclePage } from './pages/VehiclePage'

// Die Diagrammbibliothek wird erst bei Bedarf geladen.
const Costs = lazy(() => import('./pages/Costs'))
const Modifications = lazy(() => import('./pages/Modifications'))
const Documents = lazy(() => import('./pages/Documents'))
const GaragePage = lazy(() => import('./pages/Garage'))
const Privacy = lazy(() => import('./pages/Privacy'))
const Reminders = lazy(() => import('./pages/Reminders'))
const VehicleValue = lazy(() => import('./pages/VehicleValue'))

/** Öffnet erst die Datenbank. Scheitert die Umstellung, bleiben die Daten unverändert und lassen sich sichern. */
export function App() {
  const [state, setState] = useState<'open' | 'ready' | Error>('open')
  useEffect(() => {
    db.open().then(assertKnownSchema).then(repairData).then(initVehicle).then(() => {
      setState('ready')
      initSync().catch(console.error)
    }, setState)
  }, [])
  if (state === 'ready') return <Garage />
  if (state === 'open') return <p className="p-8 text-muted">Lade Daten …</p>
  return (
    <div role="alert" className="mx-auto max-w-xl space-y-3 p-8">
      <h1 className="text-lg font-semibold">Die Daten konnten nicht geöffnet werden</h1>
      <p className="text-sm text-muted">Deine Daten wurden nicht verändert. Schließe andere Tabs dieser App, prüfe den freien Speicherplatz und tippe auf „Aktualisieren und neu laden“. Vorsichtshalber kannst du den gespeicherten Stand als Datei sichern.</p>
      <p className="break-words text-xs text-muted">{state.message}</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => void applyUpdate()}>Aktualisieren und neu laden</button>
        <button className="btn" onClick={async () => {
          try { download(`service-garage-backup-${today()}.json`, await createRawBackup(), 'application/json') } catch (e) { window.alert(`Sicherung fehlgeschlagen: ${(e as Error).message}`) }
        }}>Daten sichern</button>
      </div>
    </div>
  )
}

function Garage() {
  const data = useLoadData()
  const accent = data?.settings.accent
  useEffect(() => {
    if (accent) applyAccent(accent)
  }, [accent])

  const ready = Boolean(data?.settings.setupDone)
  useEffect(() => (ready ? startNotifications() : undefined), [ready])

  if (!data) return <p className="p-8 text-muted">Lade Daten …</p>
  return (
    <DataContext.Provider value={data}>
      {/* Die Datenschutzerklärung ist auch ohne Einrichtung erreichbar. */}
      {!data.settings.setupDone && window.location.hash === '#/datenschutz' ? (
        <Suspense fallback={<p className="p-8 text-muted">Lade …</p>}><main className="mx-auto max-w-3xl p-4"><Privacy /></main></Suspense>
      ) : !data.settings.setupDone ? (
        <Setup />
      ) : (
        <HashRouter>
          <Suspense fallback={<p className="p-8 text-muted">Lade …</p>}>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Dashboard />} />
                <Route path="wartung" element={<Maintenance />} />
                <Route path="aufgaben" element={<Tasks />} />
                <Route path="reifen" element={<TiresBrakes />} />
                <Route path="tankbuch" element={<Fuel />} />
                <Route path="pflege" element={<Care />} />
                <Route path="umbauten" element={<Modifications />} />
                <Route path="dokumente" element={<Documents />} />
                <Route path="kosten" element={<Costs />} />
                <Route path="wert" element={<VehicleValue />} />
                <Route path="erinnerungen" element={<Reminders />} />
                <Route path="fahrzeug" element={<VehiclePage />} />
                <Route path="garage" element={<GaragePage />} />
                <Route path="einstellungen" element={<Settings />} />
                <Route path="bericht" element={<Report />} />
                <Route path="datenschutz" element={<Privacy />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Suspense>
        </HashRouter>
      )}
    </DataContext.Provider>
  )
}
