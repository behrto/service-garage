import { useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { Modal, StatusBadge } from './ui'
import { confirmRemove } from './Crud'
import { addMonths, fmtDate, today } from '../lib/format'
import { huTask } from '../lib/calc/hu'
import { useData } from '../hooks/useData'
import type { TaskState } from '../lib/calc/tasks'
import { save } from '../lib/repo'
import { useEditingLock } from '../lib/editing'

export function HuReminder({ states }: { states: TaskState[] }) {
  const hu = states.find(s => s.task.key === 'hu')
  const { vehicle } = useData()
  const [mode, setMode] = useState<'edit' | 'renew'>()
  const [month, setMonth] = useState('')
  const [date, setDate] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEditingLock(Boolean(mode))
  const suggested = (day: string) => day ? addMonths(day, 24).slice(0, 7) : ''
  function open(renew: boolean) {
    setMode(renew ? 'renew' : 'edit')
    setError('')
    setDate(today())
    setMonth(renew ? suggested(today()) : hu?.dueDate?.slice(0, 7) ?? '')
  }
  return (
    <section className="card mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><CalendarClock size={18} className="text-accent-text" /> Hauptuntersuchung (TÜV)</h2>
        {hu ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <StatusBadge status={hu.status} />
            <span>Fällig bis {fmtDate(hu.dueDate)}</span>
            {hu.lastDate && <span className="text-muted">Letzte HU am {fmtDate(hu.lastDate)}</span>}
          </div>
        ) : <p className="mt-1 text-sm text-muted">Trage den Monat von deiner Prüfplakette ein.</p>}
      </div>
      <div className="no-print flex flex-wrap gap-2">
        <button className="btn" onClick={() => open(false)}>{hu ? 'Frist ändern' : 'HU eintragen'}</button>
        {hu && <button className="btn btn-primary" onClick={() => open(true)}>HU bestanden</button>}
      </div>
      {mode && <Modal title={mode === 'renew' ? 'HU bestanden' : 'HU-Erinnerung'} onClose={() => setMode(undefined)}>
        <form className="grid gap-4 text-sm" onSubmit={async e => {
          e.preventDefault()
          setBusy(true)
          try {
            const next = huTask(month, mode === 'renew' ? date : hu?.lastDate, vehicle.id)
            await save('tasks', { ...next, id: hu?.task.id ?? next.id })
            setMode(undefined)
          } catch (err) {
            setError((err as Error).message)
          } finally {
            setBusy(false)
          }
        }}>
          {mode === 'renew' && <label>Prüfdatum
            <input className="input mt-1" type="date" required max={today()} value={date} onChange={e => {
              setDate(e.target.value)
              setMonth(suggested(e.target.value))
            }} />
          </label>}
          <label>Nächste HU laut Plakette
            <input className="input mt-1" type="month" placeholder="JJJJ-MM" required value={month} onChange={e => setMonth(e.target.value)} />
          </label>
          {mode === 'renew' && <p className="text-muted">24 Monate sind vorbelegt. Prüfe den Monat anhand der neuen Plakette und passe ihn bei Bedarf an.</p>}
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {hu && mode === 'edit' && <button type="button" className="btn" disabled={busy} onClick={async () => {
              try {
                if (await confirmRemove('tasks', hu.task.id, 'HU-Erinnerung')) setMode(undefined)
              } catch (err) { setError((err as Error).message) }
            }}>Erinnerung löschen</button>}
            <button className="btn btn-primary" disabled={busy}>Speichern</button>
          </div>
        </form>
      </Modal>}
    </section>
  )
}
