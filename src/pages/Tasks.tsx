import { HuReminder } from '../components/HuReminder'
import { HU_ID } from '../lib/calc/hu'
import { Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { RecordActions, confirmRemove } from '../components/Crud'
import { EntityForm } from '../components/EntityForm'
import { Details, Empty, Modal, PageHeader, StatusBadge } from '../components/ui'
import { maintenanceFields, taskFields } from '../features/fields'
import { useData, useTaskStates } from '../hooks/useData'
import { fmtDate, fmtKm, NA, today } from '../lib/format'
import { save } from '../lib/repo'
import type { RecurringTask } from '../types'
import { dueKmText, dueText, intervalText } from './taskText'

export function Tasks() {
  const { vehicle, tasks } = useData()
  const completed = tasks.filter(t => t.once && t.lastDate)
  const allStates = useTaskStates()
  const states = allStates.filter(s => s.task.id !== HU_ID)
  const [editing, setEditing] = useState<Partial<RecurringTask> | null>(null)
  const [done, setDone] = useState<RecurringTask | null>(null)
  const close = () => { setEditing(null); setDone(null) }
  return (
    <>
      <PageHeader title="Aufgaben" subtitle="Einmalig oder wiederkehrend · Der frühere Termin zählt">
        <button className="btn btn-primary" onClick={() => setEditing({ priority: 'mittel' })}><Plus size={16} /> Aufgabe anlegen</button>
      </PageHeader>
      <HuReminder states={allStates} />
      {!allStates.length && <Empty>Keine Aufgaben vorhanden.</Empty>}
      <ul className="grid gap-3 xl:grid-cols-2">
        {states.map((s) => (
          <li key={s.task.id} className="card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold">{s.task.title}</h2>
                <p className="text-sm text-muted">{s.task.category} · {intervalText(s)}</p>
              </div>
              <RecordActions onEdit={() => setEditing(s.task)} onDelete={() => confirmRemove('tasks', s.task.id, s.task.title)} />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><StatusBadge status={s.status} /><span className="text-muted">{dueText(s)}</span></div>
            <Details
              items={[
                ['Zuletzt', s.lastDate || s.lastKm !== undefined ? [s.lastDate && fmtDate(s.lastDate), s.lastKm !== undefined && fmtKm(s.lastKm)].filter(Boolean).join(' · ') : NA],
                ['Nächste Fälligkeit', s.dueKm !== undefined || s.dueDate ? [dueKmText(s), s.dueDate && fmtDate(s.dueDate)].filter(Boolean).join(' · ') : 'offen'],
                ['Priorität', s.task.priority],
              ]}
            />
            {s.task.notes && <p className="mt-2 text-sm text-muted">{s.task.notes}</p>}
            <button className="btn mt-3" onClick={() => setDone(s.task)}><Check size={15} /> {s.task.linkOil ? 'Ölwechsel erfassen' : 'Erledigt'}</button>
          </li>
        ))}
      </ul>

      {completed.length > 0 && (
        <details className="card mt-4">
          <summary className="cursor-pointer">Erledigte Einzelaufgaben ({completed.length})</summary>
          {completed.map(t => (
            <div key={t.id} className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span>{t.title} · {fmtDate(t.lastDate)}</span>
              <button className="btn" onClick={async () => {
                await save('tasks', { ...t, lastDate: undefined, lastKm: undefined })
              }}>Wieder öffnen</button>
              <RecordActions onEdit={() => setEditing(t)} onDelete={() => confirmRemove('tasks', t.id, t.title)} />
            </div>
          ))}
        </details>
      )}
      {editing && (
        <Modal title={editing.id ? 'Aufgabe bearbeiten' : 'Aufgabe anlegen'} onClose={close}>
          <EntityForm fields={editing.linkOil ? taskFields.filter(f => f.key !== 'once') : taskFields} initial={editing} onSubmit={async (v) => { await save('tasks', v.once && editing.once ? { ...v, lastDate: editing.lastDate, lastKm: editing.lastKm } : v); close() }} />
        </Modal>
      )}
      {done && (
        <Modal title={done.linkOil ? 'Ölwechsel erfassen' : `${done.title} erledigt`} onClose={close}>
          {done.linkOil ? (
            <EntityForm fields={maintenanceFields} initial={{ title: 'Ölwechsel', category: 'Ölwechsel', date: today(), km: vehicle.currentKm }} onSubmit={async (v) => { await save('maintenance', v); close() }} />
          ) : (
            <EntityForm
              fields={[{ key: 'date', label: 'Datum', type: 'date', required: true }, { key: 'km', label: 'Kilometerstand', type: 'number' }]}
              initial={{ date: today(), km: vehicle.currentKm } as { date: string; km?: number }}
              onSubmit={async ({ date, km }) => {
                await save('tasks', { ...done, lastDate: date, lastKm: km })
                if (km !== undefined && km > (vehicle.currentKm ?? 0)) await save('vehicle', { ...vehicle, currentKm: km, kmDate: date })
                close()
              }}
            />
          )}
        </Modal>
      )}
    </>
  )
}
