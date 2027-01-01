import { useLiveQuery } from 'dexie-react-hooks'
import { Bell, CalendarPlus, EyeOff } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'
import { Empty, Modal, PageHeader, StatusBadge, Tabs } from '../components/ui'
import { buildIcs, calendarEvent, isEstimate } from '../lib/calc/ics'
import { isHidden, KIND_LABEL, KM_KINDS, reminders, reminderText, SUMMER_FROM, WINTER_FROM, type Reminder } from '../lib/calc/reminders'
import { download } from '../lib/export'
import { fmtDate, today } from '../lib/format'
import { isIos, isStandalone } from '../lib/install'
import { allowNotifications, loadReminderData, notificationsSupported, testNotification } from '../lib/notify'
import { deviceState, patchDevice, subscribeDevice } from '../lib/reminderStore'
import { patchSettings, selectVehicle } from '../lib/repo'
import { REMINDER_KINDS, type ReminderKind, type ReminderRule, type ReminderSettings, type Settings } from '../types'

const GROUPS = [['overdue', 'Überfällig'], ['soon', 'Demnächst fällig'], ['open', 'Offen']] as const
const DAYS = [1, 3, 7, 14, 30, 60, 90]
const KMS = [100, 500, 1000, 2000]
const CHECK = 'size-4 shrink-0 accent-(--accent)'
const ROW = 'flex min-h-11 items-center gap-2 text-sm'
const SUMMARY = 'min-h-11 cursor-pointer content-center font-semibold'

function Item({ r, several, hidden }: { r: Reminder; several: boolean; hidden?: boolean }) {
  const navigate = useNavigate()
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0 break-words">
        <p className="text-sm font-medium">{r.title}</p>
        <p className="text-xs text-muted">{[several && r.vehicle, KIND_LABEL[r.kind], reminderText(r)].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* Auf dem Handy nennt die Überschrift die Stufe. */}
        {(r.stage === 'overdue' || r.stage === 'soon') && <span className="hidden sm:contents"><StatusBadge status={r.stage} /></span>}
        <button type="button" className="btn" onClick={() => void selectVehicle(r.vehicleId).then(() => navigate(r.link))}>Öffnen</button>
        <button type="button" className="btn" aria-label={`${r.title} ${hidden ? 'wieder einblenden' : 'ausblenden'}`}
          onClick={() => patchDevice((s) => {
            const next = { ...s.hidden }
            if (hidden) delete next[r.id]
            else next[r.id] = r.signature
            return { hidden: next }
          })}>
          {hidden ? 'Einblenden' : <><EyeOff size={15} /> Ausblenden</>}
        </button>
      </div>
    </li>
  )
}

function CalendarExport({ list, several, onClose }: { list: Reminder[]; several: boolean; onClose: () => void }) {
  const [estimates, setEstimates] = useState(false)
  const [neutral, setNeutral] = useState(false)
  const [changed, setChanged] = useState<Record<string, boolean>>({})
  const day = today()
  const options = list.filter((r) => r.date || (estimates && r.estimate))
  const dateOf = (r: Reminder) => (r.date ?? r.estimate)!
  // Vergangene Termine sind nicht vorausgewählt.
  const chosen = (r: Reminder) => changed[r.id] ?? dateOf(r) >= day
  const selected = options.filter(chosen)

  return (
    <Modal title="In den Kalender übernehmen" onClose={onClose}>
      <div className="space-y-3 text-sm">
        <p className="text-muted">Die Datei enthält ganztägige Termine mit Erinnerung nach deiner Vorwarnzeit. Dein Kalender kann dann auch erinnern, wenn die App geschlossen ist. Spätere Änderungen werden nicht automatisch übertragen; ob ein erneuter Import vorhandene Termine ersetzt oder doppelt anlegt, hängt vom Kalender ab.</p>
        <div>
          <label className={ROW}><input type="checkbox" className={CHECK} checked={neutral} onChange={(e) => setNeutral(e.target.checked)} /> Neutrale Titel (ohne Fahrzeug und Bezeichnung)</label>
          <label className={ROW}><input type="checkbox" className={CHECK} checked={estimates} onChange={(e) => setEstimates(e.target.checked)} /> Aus Kilometern geschätzte Termine aufnehmen</label>
        </div>
        {!options.length && <p>Keine Fristen mit Datum vorhanden.</p>}
        <ul className="max-h-[40dvh] overflow-y-auto border-y border-line">
          {options.map((r) => (
            <li key={r.id}>
              <label className={`${ROW} py-1`}>
                <input type="checkbox" className={CHECK} checked={chosen(r)} onChange={(e) => setChanged((old) => ({ ...old, [r.id]: e.target.checked }))} />
                <span className="min-w-0 break-words">{r.title}<span className="block text-xs text-muted">{[several && r.vehicle, `${fmtDate(dateOf(r))}${isEstimate(r) ? ' (geschätzt)' : ''}`].filter(Boolean).join(' · ')}</span></span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <button type="button" className="btn btn-primary" disabled={!selected.length} onClick={() => {
            const events = selected.flatMap((r) => calendarEvent(r, neutral) ?? [])
            download(`service-garage-termine-${day}.ics`, buildIcs(events), 'text/calendar;charset=utf-8')
          }}>Kalenderdatei speichern ({selected.length})</button>
        </div>
      </div>
    </Modal>
  )
}

/** Auswahl fester Werte oder ein eigener; leer heißt Standard. */
function Lead({ kind, label, value, options, fallback, unit, onChange }: { kind: string; label: string; value?: number; options: number[]; fallback: number; unit: string; onChange: (v?: number) => void }) {
  const [custom, setCustom] = useState(value !== undefined && !options.includes(value))
  const num = (n: number) => n.toLocaleString('de-DE')
  return (
    <div className="min-w-0 flex-1 basis-44">
      <label className="block text-xs text-muted">{label}
        <select className="input mt-1" aria-label={`${kind}: ${label}`} value={custom ? 'custom' : value ?? ''} onChange={(e) => {
          setCustom(e.target.value === 'custom')
          if (e.target.value !== 'custom') onChange(e.target.value === '' ? undefined : Number(e.target.value))
        }}>
          <option value="">Standard ({num(fallback)} {unit})</option>
          {options.map((n) => <option key={n} value={n}>{num(n)} {unit}</option>)}
          <option value="custom">Eigener Wert</option>
        </select>
      </label>
      {custom && (
        <input type="number" inputMode="numeric" min={0} step={1} className="input mt-1" aria-label={`${kind}: ${label}, eigener Wert`} defaultValue={value ?? ''}
          onChange={(e) => {
            const n = Number(e.target.value)
            if (e.target.value !== '' && Number.isInteger(n) && n >= 0) onChange(n)
          }} />
      )}
    </div>
  )
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const LAST_DAY = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

function DayOfYear({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [month, day] = value.split('-').map(Number)
  const set = (m: number, d: number) => onChange(`${String(m).padStart(2, '0')}-${String(Math.min(d, LAST_DAY[m - 1])).padStart(2, '0')}`)
  return (
    <fieldset className="min-w-0 flex-1 basis-56">
      <legend className="mb-1 text-xs text-muted">{label}</legend>
      <div className="flex gap-2">
        <select className="input max-w-24" aria-label={`${label}: Tag`} value={day} onChange={(e) => set(month, Number(e.target.value))}>
          {Array.from({ length: LAST_DAY[month - 1] }, (_, i) => <option key={i} value={i + 1}>{i + 1}.</option>)}
        </select>
        <select className="input" aria-label={`${label}: Monat`} value={month} onChange={(e) => set(Number(e.target.value), day)}>
          {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
      </div>
    </fieldset>
  )
}

function SystemNotes() {
  const device = useSyncExternalStore(subscribeDevice, deviceState)
  const [message, setMessage] = useState('')
  const supported = notificationsSupported()
  const permission = supported ? Notification.permission : 'default'
  const active = supported && device.consent && permission === 'granted'
  const quiet = (patch: Partial<typeof device.quiet>) => patchDevice((s) => ({ quiet: { ...s.quiet, ...patch } }))

  return (
    <section className="card space-y-3">
      <h2 className="font-semibold">Hinweise auf diesem Gerät</h2>
      <p className="text-sm text-muted">Systemhinweise erscheinen ausschließlich, während die App geöffnet ist oder wenn sie in den Vordergrund kommt. Bei geschlossener App kommt nichts an; dafür gibt es den Kalenderexport. Jede Frist wird je Stufe (bald fällig, überfällig) einmal gemeldet.</p>
      {!supported ? (
        <p className="text-sm">{isIos() && !isStandalone()
          ? 'Auf iPhone und iPad sind Hinweise ab iOS 16.4 für Web-Apps auf dem Home-Bildschirm vorgesehen. Füge die App dort hinzu (Teilen → „Zum Home-Bildschirm“) und öffne sie von dort.'
          : 'Dieser Browser bietet hier keine Systemhinweise.'}</p>
      ) : active ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={() => {
            testNotification().then(() => setMessage('Testhinweis gesendet. Erscheint nichts, prüfe die Mitteilungs-Einstellungen des Geräts.'), (err) => setMessage(`Testhinweis nicht möglich: ${(err as Error).message}`))
          }}><Bell size={16} /> Testhinweis senden</button>
          <button type="button" className="btn" onClick={() => { patchDevice(() => ({ consent: false })); setMessage('') }}>Hinweise ausschalten</button>
        </div>
      ) : permission === 'denied' ? (
        <p className="text-sm">Hinweise sind für diese Seite blockiert. Erlaube sie in den Einstellungen des Browsers oder Geräts.</p>
      ) : (
        <button type="button" className="btn btn-primary" onClick={() => void allowNotifications().catch((err) => setMessage((err as Error).message))}><Bell size={16} /> Hinweise erlauben</button>
      )}
      <p role="status" className="text-sm">{message}</p>
      <label className={ROW}>
        <input type="checkbox" className={CHECK} checked={Boolean(device.detailed)} onChange={(e) => patchDevice(() => ({ detailed: e.target.checked }))} />
        Fahrzeug und Bezeichnung im Hinweis nennen (sonst neutraler Text)
      </label>
      <div className="flex flex-wrap gap-2">
        <label className="min-w-0 flex-1 basis-32 text-xs text-muted">Ruhezeit von<input type="time" className="input mt-1" value={device.quiet.from} onChange={(e) => quiet({ from: e.target.value })} /></label>
        <label className="min-w-0 flex-1 basis-32 text-xs text-muted">Ruhezeit bis<input type="time" className="input mt-1" value={device.quiet.to} onChange={(e) => quiet({ to: e.target.value })} /></label>
      </div>
      <p className="text-xs text-muted">Diese Angaben, die Erlaubnis und ausgeblendete Fristen gelten nur für dieses Gerät.</p>
    </section>
  )
}

function Rules({ settings }: { settings: Settings }) {
  const config = settings.reminders ?? {}
  const save = (next: ReminderSettings) => void patchSettings({ reminders: next })
  function rule(kind: ReminderKind, patch: ReminderRule) {
    const merged: ReminderRule = { ...config.kinds?.[kind], ...patch }
    for (const key of ['off', 'days', 'km'] as const) if (merged[key] === undefined || merged[key] === false) delete merged[key]
    const kinds = { ...config.kinds, [kind]: merged }
    if (!Object.keys(merged).length) delete kinds[kind]
    save({ ...config, kinds })
  }
  return (
    <>
      <section className="card">
        <h2 className="font-semibold">Arten und Vorwarnzeit</h2>
        <p className="mb-2 mt-1 text-sm text-muted">„Standard“ nutzt die Werte aus den Einstellungen; bei kurzen Intervallen wird er gekürzt. Diese Angaben gelten für alle Fahrzeuge und werden mit gesichert und abgeglichen.</p>
        <ul className="divide-y divide-line">
          {REMINDER_KINDS.map((kind) => {
            const value = config.kinds?.[kind] ?? {}
            return (
              <li key={kind} className="py-2">
                <label className={`${ROW} font-medium`}>
                  <input type="checkbox" className={CHECK} checked={!value.off} onChange={(e) => rule(kind, { off: !e.target.checked })} />
                  {KIND_LABEL[kind]}
                </label>
                {kind === 'inspection' && <p className="text-xs text-muted">Aufgaben mit „Inspektion“ im Namen.</p>}
                {!value.off && kind !== 'registration' && (
                  <div className="flex flex-wrap gap-2">
                    <Lead kind={KIND_LABEL[kind]} label="Tage vorher" value={value.days} options={DAYS} fallback={settings.soonDays} unit="Tage" onChange={(days) => rule(kind, { days })} />
                    {KM_KINDS.includes(kind) && <Lead kind={KIND_LABEL[kind]} label="Kilometer vorher" value={value.km} options={KMS} fallback={settings.soonKm} unit="km" onChange={(km) => rule(kind, { km })} />}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>
      <section className="card">
        <h2 className="font-semibold">Stichtage für den Reifenwechsel</h2>
        <p className="mb-3 mt-1 text-sm text-muted">Deine eigenen Termine, keine gesetzliche Vorgabe. Erinnert wird nur, wenn es einen Sommer- und einen Winterradsatz gibt und einer davon montiert ist.</p>
        <div className="flex flex-wrap gap-3">
          <DayOfYear label="Sommerräder ab" value={config.summerFrom ?? SUMMER_FROM} onChange={(summerFrom) => save({ ...config, summerFrom })} />
          <DayOfYear label="Winterräder ab" value={config.winterFrom ?? WINTER_FROM} onChange={(winterFrom) => save({ ...config, winterFrom })} />
        </div>
      </section>
    </>
  )
}

const VIEWS = ['Fristen', 'Einstellungen'] as const

export default function Reminders() {
  const data = useLiveQuery(loadReminderData)
  const device = useSyncExternalStore(subscribeDevice, deviceState)
  const [view, setView] = useState<(typeof VIEWS)[number]>('Fristen')
  const [exporting, setExporting] = useState(false)
  if (!data) return <p className="text-muted">Lade …</p>
  const all = reminders(data.sources, data.settings, today())
  const hidden = all.filter((r) => isHidden(r, device.hidden))
  const shown = all.filter((r) => !isHidden(r, device.hidden))
  const later = shown.filter((r) => r.stage === 'later')
  const several = new Set(all.map((r) => r.vehicleId)).size > 1

  return (
    <>
      <PageHeader title="Erinnerungen" subtitle="Fristen aller aktiven Fahrzeuge">
        {view === 'Fristen' && <button type="button" className="btn btn-primary" onClick={() => setExporting(true)}><CalendarPlus size={16} /> In den Kalender</button>}
      </PageHeader>
      <Tabs tabs={VIEWS} value={view} onChange={setView} />
      {view === 'Einstellungen' ? (
        <div className="space-y-4">
          <SystemNotes />
          <Rules settings={data.settings} />
        </div>
      ) : (
        <div className="space-y-4">
          {shown.length === later.length && <Empty>Gerade steht nichts an.</Empty>}
          {GROUPS.map(([stage, title]) => {
            const items = shown.filter((r) => r.stage === stage)
            return items.length > 0 && (
              <section key={stage} className="card">
                <h2 className="font-semibold">{title} <span className="text-muted">({items.length})</span></h2>
                <ul className="divide-y divide-line">{items.map((r) => <Item key={r.id} r={r} several={several} />)}</ul>
              </section>
            )
          })}
          {later.length > 0 && (
            <details className="card">
              <summary className={SUMMARY}>Später ({later.length})</summary>
              <ul className="divide-y divide-line">{later.map((r) => <Item key={r.id} r={r} several={several} />)}</ul>
            </details>
          )}
          {hidden.length > 0 && (
            <details className="card">
              <summary className={SUMMARY}>Ausgeblendet ({hidden.length})</summary>
              <p className="text-sm text-muted">Bleibt ausgeblendet, bis sich die Frist ändert.</p>
              <ul className="divide-y divide-line">{hidden.map((r) => <Item key={r.id} r={r} several={several} hidden />)}</ul>
            </details>
          )}
        </div>
      )}
      {exporting && <CalendarExport list={shown} several={several} onClose={() => setExporting(false)} />}
    </>
  )
}
