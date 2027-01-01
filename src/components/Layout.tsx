import { useSyncExternalStore } from 'react'
import { subscribe, snapshot } from '../lib/autoBackup'
import { Bell, CarFront, Fuel, CircleDot, FileText, Gauge, Hammer, History, LayoutDashboard, ListChecks, MoreHorizontal, Settings, Sparkles, TrendingDown, Wallet, Warehouse } from 'lucide-react'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { loadNotice, subscribeSync, syncStatus } from '../lib/sync/status'
import { useData } from '../hooks/useData'
import { isActive, vehicleLabel } from '../lib/calc/vehicles'
import { selectVehicle } from '../lib/repo'
import { applyUpdate } from '../lib/update'
import { UpdateNotice } from './UpdateNotice'

const NAV = [
  { to: '/', label: 'Dashboard', short: 'Start', icon: LayoutDashboard },
  { to: '/wartung', label: 'Wartungshistorie', short: 'Wartung', icon: History },
  { to: '/aufgaben', label: 'Aufgaben', short: 'Aufgaben', icon: ListChecks },
  { to: '/reifen', label: 'Reifen & Bremsen', short: 'Reifen', icon: CircleDot },
  { to: '/tankbuch', label: 'Tankbuch', short: 'Tanken', icon: Fuel },
  { to: '/pflege', label: 'Fahrzeugpflege', short: 'Pflege', icon: Sparkles },
  { to: '/umbauten', label: 'Umbauten & Zubehör', short: 'Umbauten', icon: Hammer },
  { to: '/dokumente', label: 'Dokumente', short: 'Dokumente', icon: FileText },
  { to: '/kosten', label: 'Kosten & Auswertungen', short: 'Kosten', icon: Wallet },
  { to: '/wert', label: 'Fahrzeugwert', short: 'Wert', icon: TrendingDown },
  { to: '/erinnerungen', label: 'Erinnerungen', short: 'Erinnerungen', icon: Bell },
  { to: '/fahrzeug', label: 'Fahrzeugdaten', short: 'Fahrzeug', icon: CarFront },
  { to: '/garage', label: 'Garage', short: 'Garage', icon: Warehouse },
  { to: '/einstellungen', label: 'Einstellungen & Export', short: 'Einstellungen', icon: Settings },
]

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-lg border-l-2 px-3 py-2.5 text-sm font-medium transition-all duration-200 ${isActive ? 'border-accent bg-raised text-zinc-100' : 'border-transparent text-muted hover:bg-raised/60 hover:text-zinc-100'}`

/** Erst ab zwei Fahrzeugen sichtbar. */
function VehicleSwitcher({ className }: { className: string }) {
  const { vehicle, vehicles = [] } = useData()
  if (vehicles.length < 2) return null
  const group = (label: string, active: boolean) => {
    const list = vehicles.filter((v) => isActive(v) === active)
    return list.length > 0 && (
      <optgroup label={label}>
        {list.map((v) => <option key={v.id} value={v.id}>{vehicleLabel(v)}</option>)}
      </optgroup>
    )
  }
  return (
    <label className={`no-print block min-w-0 ${className}`}>
      <span className="mb-1 block text-xs font-medium text-muted">Fahrzeug</span>
      <select className="input w-full" aria-label="Fahrzeug" value={vehicle.id} onChange={(e) => void selectVehicle(e.target.value)}>
        {group('Aktiv', true)}
        {group('Archiviert und verkauft', false)}
      </select>
    </label>
  )
}

/** Dezenter Hinweis, wenn der Abgleich etwas braucht. */
function SyncNotice() {
  const notice = useLiveQuery(loadNotice)
  const { phase } = useSyncExternalStore(subscribeSync, syncStatus)
  const { pathname } = useLocation()
  if (!notice || pathname === '/einstellungen') return null
  const text = notice.conflicts ? `Abgleich: ${notice.conflicts} ${notice.conflicts === 1 ? 'Konflikt wartet' : 'Konflikte warten'} auf deine Entscheidung.`
    : !notice.connected ? undefined
      : notice.decision ? 'Der Abgleich wartet auf deine Entscheidung.'
        : phase === 'auth' ? 'Zum Abgleichen bitte wieder bei Google anmelden.'
          : phase === 'update' ? 'Abgleich angehalten: Bitte die App aktualisieren.'
            : phase === 'full' ? 'Abgleich angehalten: Der Cloud-Speicher ist voll.' : undefined
  if (!text) return null
  return (
    <p role="status" className="card no-print mb-4 flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <span className="min-w-0 break-words">{text}</span>
      {phase === 'update' && <button type="button" className="btn" onClick={() => void applyUpdate()}>Jetzt aktualisieren</button>}
      <Link to="/einstellungen" className="inline-flex min-h-11 items-center underline sm:min-h-8">Ansehen</Link>
    </p>
  )
}

export function Layout() {
  const { vehicle } = useData()
  const auto = useSyncExternalStore(subscribe, snapshot)
  const [more, setMore] = useState(false)
  const { pathname } = useLocation()
  const tab = (active: boolean) => `flex flex-1 flex-col items-center gap-1 py-2 text-[11px] transition-colors duration-200 ${active ? 'text-accent-text' : 'text-muted'}`
  return (
    <div className="min-h-dvh lg:flex">
      <aside className="no-print sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-line bg-surface p-3 lg:block lg:overflow-y-auto">
        <div className="flex items-center gap-2 px-3 py-4 text-lg font-bold tracking-tight">
          <Gauge className="text-accent-text" /> Service Garage
        </div>
        <VehicleSwitcher className="mb-3 px-1" />
        <nav className="space-y-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={linkClass}><Icon size={18} /> {label}</NavLink>
          ))}
        </nav>
      </aside>
      <main className="mx-auto w-full min-w-0 max-w-6xl p-4 pb-28 sm:p-6 sm:pb-28 lg:p-8">
        {auto.error && <p role="alert" className="card mb-4">{auto.message}</p>}
        <UpdateNotice />
        <SyncNotice />
        <VehicleSwitcher className="mb-4 lg:hidden" />
        {!isActive(vehicle) && (
          <p className="card no-print mb-4 break-words text-sm">{vehicleLabel(vehicle)} ist {vehicle.status === 'Verkauft' ? 'als verkauft markiert' : 'archiviert'}. Alle Daten bleiben einsehbar; in Übersichten werden keine fälligen Aufgaben angezeigt.</p>
        )}
        {/* Seitenwechsel blenden weich über. Ein Fahrzeugwechsel baut die Seite neu auf und schließt Dialoge. */}
        <div key={pathname === '/garage' ? pathname : `${pathname} ${vehicle.id}`} className="page-enter">
          <Outlet />
        </div>
      </main>
      <nav className="no-print fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        {more && (
          <div className="grid gap-1 border-b border-line p-2 sm:grid-cols-2">
            {NAV.slice(4).map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={linkClass} onClick={() => setMore(false)}><Icon size={18} /> {label}</NavLink>
            ))}
          </div>
        )}
        <div className="flex">
          {NAV.slice(0, 4).map(({ to, short, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setMore(false)} className={({ isActive }) => tab(isActive)}><Icon size={20} />{short}</NavLink>
          ))}
          <button className={tab(NAV.slice(4).some((n) => n.to === pathname))} onClick={() => setMore(!more)} aria-expanded={more}><MoreHorizontal size={20} />Mehr</button>
        </div>
      </nav>
    </div>
  )
}
