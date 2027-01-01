import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Layout } from './components/Layout'
import { DataContext, useLoadData } from './hooks/useData'
import { applyAccent } from './lib/theme'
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

export function App() {
  const data = useLoadData()
  const accent = data?.settings.accent
  useEffect(() => {
    if (accent) applyAccent(accent)
  }, [accent])

  if (!data) return <p className="p-8 text-muted">Lade Daten …</p>
  return (
    <DataContext.Provider value={data}>
      {!data.settings.setupDone ? (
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
                <Route path="kosten" element={<Costs />} />
                <Route path="fahrzeug" element={<VehiclePage />} />
                <Route path="einstellungen" element={<Settings />} />
                <Route path="bericht" element={<Report />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Suspense>
        </HashRouter>
      )}
    </DataContext.Provider>
  )
}
