import { isActive } from '../lib/calc/vehicles'
import { HuReminder } from '../components/HuReminder'
import { useSyncExternalStore } from 'react'
import { subscribe, snapshot } from '../lib/autoBackup'
import { Bell, CalendarClock, CarFront, CircleDot, Droplet, Euro, Gauge, Hammer, TrendingDown, TriangleAlert, Wrench } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { EntityForm } from '../components/EntityForm'
import { SortableGrid } from '../components/SortableGrid'
import { Empty, Modal, PageHeader, Stat, StatusBadge } from '../components/ui'
import { mileageText, mm, treadState } from '../components/WheelSetCard'
import { isPlanned, modStats } from '../lib/calc/modifications'
import { visibleTiles } from '../lib/tileOrder'
import { useCosts, useData, useTaskStates, useTires, useValue } from '../hooks/useData'
import type { TaskState } from '../lib/calc/tasks'
import { downloadBackup } from '../lib/export'
import { useLiveQuery } from 'dexie-react-hooks'
import { isHidden, reminders } from '../lib/calc/reminders'
import { loadReminderData } from '../lib/notify'
import { deviceState, subscribeDevice } from '../lib/reminderStore'
import { mileagePoints } from '../lib/calc/mileage'
import { AnimatedValue } from '../components/motion'
import { daysBetween, fmtDate, fmtEur, fmtKm, fmtNum, today } from '../lib/format'
import { patchSettings, save } from '../lib/repo'
import { dueKmText, dueText } from './taskText'
import { vehicleFields } from '../features/fields'
import { lossLabel, uncertainty } from '../lib/calc/value'

// Die Diagrammbibliothek wird erst bei Bedarf geladen.
const MileageChart = lazy(() => import('../components/MileageChart'))

function TaskList({ title, items, empty }: { title: string; items: TaskState[]; empty: string }) {
  return (
    <section className="card">
      <h2 className="mb-3 font-semibold">{title} <span className="text-muted">({items.length})</span></h2>
      {!items.length && <p className="text-sm text-muted">{empty}</p>}
      <ul className="divide-y divide-line">
        {items.map((s) => (
          <li key={s.task.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
            <Link to="/aufgaben" className="min-w-0 hover:text-accent-text">
              <span className="block text-sm font-medium">{s.task.title}</span>
              <span className="text-xs text-muted">{dueText(s)}</span>
            </Link>
            <StatusBadge status={s.status} />
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Dashboard() {
  const data = useData()
  const { vehicle, settings } = data
  const allStates = useTaskStates()
  // Archivierte und verkaufte Fahrzeuge erzeugen hier keine fälligen Aufgaben.
  const current = isActive(vehicle)
  const states = current ? allStates : []
  const costs = useCosts()
  const value = useValue()
  // Die Wert-Kacheln erscheinen erst mit einer zählenden Bewertung.
  const rated = value.valuations.length > 0
  const unsure = value.costs ? uncertainty(value.costs) : ''
  const toValue = (text: string) => <><Link to="/wert" className="underline">Fahrzeugwert</Link> · {text}</>
  const mounted = Object.values(useTires()).find((t) => t.set.mounted && !t.set.soldDate)
  const mods = modStats(data, today(), settings.soonDays)
  const [editKm, setEditKm] = useState(false)
  const reminderData = useLiveQuery(loadReminderData)
  const device = useSyncExternalStore(subscribeDevice, deviceState, deviceState)
  const due = reminderData ? reminders(reminderData.sources, reminderData.settings, today()).filter((r) => r.stage !== 'later' && !isHidden(r, device.hidden)) : []
  const late = due.filter((r) => r.stage === 'overdue').length

  const of = (...status: TaskState['status'][]) => states.filter((s) => status.includes(s.status))
  const oil = states.find((s) => s.task.linkOil)
  // Aufgaben aus Umbauten (z. B. Garantieablauf) sind keine Wartung.
  const next = states.find((s) => !s.task.sourceId && (s.dueKm !== undefined || s.dueDate !== undefined))
  const name = vehicle.name || [vehicle.make, vehicle.model].filter(Boolean).join(' ')

  const activities = [
    ...data.maintenance.map((e) => ({ id: e.id, date: e.date, km: e.km, text: e.title, kind: 'Wartung' })),
    ...data.tireChanges.map((e) => ({ id: e.id, date: e.date, km: e.km, text: e.action === 'Demontage' ? 'Räder demontiert' : 'Reifenwechsel', kind: 'Reifen' })),
    ...data.brakes.map((e) => ({ id: e.id, date: e.date, km: e.km, text: `${e.action} ${e.part} ${e.axle}`, kind: 'Bremsen' })),
    ...data.care.map((e) => ({ id: e.id, date: e.date, km: e.km, text: e.type, kind: 'Pflege' })),
    ...data.modifications.flatMap((m) => {
      const date = m.installDate ?? m.purchaseDate
      return date && !isPlanned(m) ? [{ id: m.id, date, km: m.installDate ? m.km : undefined, text: m.title, kind: 'Umbau' }] : []
    }),
  ].sort((a, b) => (b.km ?? -1) - (a.km ?? -1) || (b.date ?? '').localeCompare(a.date ?? '')).slice(0, 6)

  const kmPoints = mileagePoints([
    // Die Erstzulassung ist der Nullpunkt der Kurve.
    { date: vehicle.firstRegistration, km: 0 },
    { date: vehicle.handoverDate, km: vehicle.handoverKm },
    ...(vehicle.kmLog ?? []),
    { date: vehicle.kmDate, km: vehicle.currentKm },
    ...data.maintenance, ...data.tireChanges, ...data.measurements, ...data.brakes, ...data.care, ...data.expenses,
    ...(data.valuations ?? []),
    ...data.modifications.filter((m) => !isPlanned(m)).map((m) => ({ date: m.installDate, km: m.km })),
    ...data.tasks.map((t) => ({ date: t.lastDate, km: t.lastKm })),
  ])

  const hasData = data.maintenance.length + data.expenses.length + data.care.length + data.modifications.length > 0 || data.tasks.some(t => t.key === 'hu')
  const auto = useSyncExternalStore(subscribe, snapshot, snapshot)
  const backupDue = !auto.active && hasData && (!settings.lastBackup || daysBetween(settings.lastBackup, today()) > 30)

  return (
    <>
      <PageHeader title="Dashboard" />
      {backupDue && (
        <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 border-amber-400/40">
          <p className="text-sm">{settings.lastBackup ? `Letzter manueller Export am ${fmtDate(settings.lastBackup)}.` : 'Noch kein manueller Export.'} Sichere deine Daten regelmäßig außerhalb des Browsers.</p>
          <button className="btn" onClick={downloadBackup}>Backup jetzt speichern</button>
        </div>
      )}

      <section className="card mb-4 border-l-4 border-l-accent">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <CarFront size={40} className="shrink-0 text-accent-text" />
            <div className="min-w-0 break-words">
              <h2 className="text-xl font-semibold">{name || <Link to="/fahrzeug" className="underline">Fahrzeug anlegen</Link>}</h2>
              <p className="text-sm text-muted">
                {[vehicle.engine, vehicle.powerPs && `${vehicle.powerPs} PS`, vehicle.transmission].filter(Boolean).join(' · ')}
              </p>
              <p className="text-sm text-muted">Erstzulassung: {fmtDate(vehicle.firstRegistration)}</p>
            </div>
          </div>
          <div className="w-full border-t border-line pt-3 sm:w-auto sm:border-0 sm:pt-0 sm:text-right">
            <p className="text-xs uppercase tracking-wider text-muted">Gesamtlaufleistung</p>
            <p className="text-3xl font-bold"><AnimatedValue value={fmtKm(vehicle.currentKm)} onMount /></p>
            <p className="text-xs text-muted">Stand {fmtDate(vehicle.kmDate)}</p>
            <button className="btn mt-2" onClick={() => setEditKm(true)}><Gauge size={15} /> km aktualisieren</button>
          </div>
        </div>
      </section>

      {current && <HuReminder states={states} />}
      <section className="card mb-4 min-w-0">
        <h2 className="mb-1 font-semibold">Laufleistung im Zeitverlauf</h2>
        {kmPoints.length < 2 ? (
          <p className="text-sm text-muted">Der Verlauf erscheint, sobald ein Kilometerstand mit Datum vorliegt und die Erstzulassung eingetragen ist (oder ab zwei Ständen mit verschiedenem Datum).</p>
        ) : (
          <Suspense fallback={<p className="text-sm text-muted">Lade …</p>}>
            <MileageChart points={kmPoints} />
          </Suspense>
        )}
      </section>

      <p className="no-print mb-2 text-xs text-muted">Kacheln zum Umsortieren ziehen, auf dem Handy dafür kurz gedrückt halten.</p>
      <SortableGrid
        className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        order={settings.statOrder}
        onReorder={(statOrder) => void patchSettings({ statOrder })}
        tiles={visibleTiles({
          oil: current && <Stat label="Nächster Ölwechsel" icon={<Droplet size={18} />} value={oil?.dueKm !== undefined ? dueKmText(oil) : oil?.dueDate ? fmtDate(oil.dueDate) : 'offen'} hint={oil ? dueText(oil) : 'keine Ölwechsel-Aufgabe'} />,
          next: current && <Stat label="Nächste Wartung" icon={<CalendarClock size={18} />} value={next?.task.title ?? 'offen'} hint={next ? dueText(next) : 'Noch nichts berechenbar'} />,
          overdue: current && <Stat label="Überfällig" icon={<TriangleAlert size={18} />} value={of('overdue').length} hint={`${of('soon').length} demnächst fällig`} />,
          year: <Stat label={`Wartung ${today().slice(0, 4)}`} icon={<Wrench size={18} />} value={fmtEur(costs.serviceThisYear)} hint="erfasste Kosten" />,
          total: <Stat label="Gesamtkosten" icon={<Euro size={18} />} value={fmtEur(costs.total)} hint={[costs.missing && `${costs.missing} Wartung(en) ohne Kostenangabe`, costs.missingMods && `${costs.missingMods} Umbau(ten) mit fehlenden Beträgen`].filter(Boolean).join(' · ') || 'alle erfassten Ausgaben'} />,
          perKm: <Stat label="Kosten pro km" icon={<Euro size={18} />} value={costs.perKm === undefined || !costs.items.length ? '–' : `${(costs.perKm * 100).toFixed(1).replace('.', ',')} ct`} hint={vehicle.handoverKm === undefined ? 'bezogen auf die Gesamtlaufleistung' : 'seit Übernahme'} />,
          tires: mounted && <Stat label="Montierter Radsatz" icon={<CircleDot size={18} />} value={mounted.set.name} hint={<>{mileageText(mounted)}{mounted.wear.latest && ` · Profil ${mm(mounted.wear.latest.min)}`}{treadState(mounted)?.bad && <span className={`block ${treadState(mounted)!.color}`}>{treadState(mounted)!.text}</span>}</>} />,
          mods: data.modifications.length > 0 && <Stat label="Umbauten & Zubehör" icon={<Hammer size={18} />} value={`${mods.installed} verbaut`} hint={<><Link to="/umbauten" className="underline">{mods.openRegistrations} offene Eintragung(en)</Link>{mods.planned > 0 && ` · ${mods.plannedIncomplete ? 'mind. ' : ''}${fmtEur(mods.plannedSum)} geplant`}</>} />,
          reminders: due.length > 0 && <Stat label="Erinnerungen" icon={<Bell size={18} />} value={`${due.length} anstehend`} hint={<><Link to="/erinnerungen" className="underline">Alle Fahrzeuge ansehen</Link>{late > 0 && ` · ${late} überfällig`}</>} />,
          value: rated && value.end && <Stat label={value.sold ? 'Verkaufspreis' : 'Fahrzeugwert'} icon={<TrendingDown size={18} />} value={fmtEur(value.end.value)} hint={toValue(`Stand ${fmtDate(value.end.date)}`)} />,
          loss: rated && <Stat label={lossLabel(value.loss)} icon={<TrendingDown size={18} />} value={value.loss === undefined ? '–' : fmtEur(Math.abs(value.loss))} hint={toValue(value.loss === undefined ? 'Kaufpreis fehlt' : value.start ? `Kauf bis ${fmtDate(value.end!.date)}` : 'gegenüber dem Kaufpreis')} />,
          economic: rated && <Stat label="Kosten inkl. Wertverlust" icon={<Euro size={18} />} value={value.costs?.economic === undefined ? '–' : `${unsure}${fmtEur(value.costs.economic)}`} hint={toValue(value.costs?.economic === undefined ? `${value.missing.join(', ') || 'Angaben'} fehlt` : `Kauf bis ${fmtDate(value.end!.date)}`)} />,
          effectiveKm: rated && <Stat label="Effektiv pro km" icon={<Euro size={18} />} value={value.costs?.perKm.value === undefined ? '–' : `${unsure}${fmtNum(value.costs.perKm.value * 100)} ct`} hint={toValue(value.costs?.perKm.value !== undefined ? 'inkl. Wertverlust' : value.costs?.perKm.reason ?? `${value.missing.join(', ') || 'Angaben'} fehlt`)} />,
        }, settings.hiddenTiles)}
      />

      <SortableGrid
        className="grid gap-4 lg:grid-cols-2"
        order={settings.panelOrder}
        onReorder={(panelOrder) => void patchSettings({ panelOrder })}
        tiles={visibleTiles({
          overdue: current && <TaskList title="Überfällig" items={of('overdue')} empty="Nichts überfällig." />,
          soon: current && <TaskList title="Demnächst fällig" items={of('soon')} empty="In nächster Zeit steht nichts an." />,
          open: current && <TaskList title="Noch offen" items={of('never', 'open')} empty="Keine offenen Aufgaben." />,
          activity: (
            <section className="card">
              <h2 className="mb-3 font-semibold">Letzte Aktivitäten</h2>
              {!activities.length && <Empty>Noch keine Einträge.</Empty>}
              <ul className="divide-y divide-line">
                {activities.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3 py-2.5 text-sm">
                    <span><span className="block font-medium">{a.text}</span><span className="text-xs text-muted">{a.kind} · {fmtDate(a.date)}</span></span>
                    <span className="shrink-0 text-muted">{fmtKm(a.km)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ),
        })}
      />

      {editKm && (
        <Modal title="Kilometerstand aktualisieren" onClose={() => setEditKm(false)}>
          <EntityForm
            fields={vehicleFields.filter((f) => f.key === 'currentKm' || f.key === 'kmDate')}
            initial={{ ...vehicle, kmDate: today() }}
            onSubmit={async (v) => {
              await save('vehicle', v)
              setEditKm(false)
            }}
          />
        </Modal>
      )}
    </>
  )
}
