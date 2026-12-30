import type { TaskState } from '../lib/calc/tasks'
import { fmtDate, fmtKm, fmtNum } from '../lib/format'

export function intervalText({ task }: TaskState) {
  const range = (a: number, b?: number) => (b && b !== a ? `${fmtNum(a)}–${fmtNum(b)}` : fmtNum(a))
  const parts = [
    task.kmMin && `alle ${range(task.kmMin, task.kmMax)} km`,
    task.months && (task.months === 1 && !task.monthsMax ? 'monatlich' : `alle ${range(task.months, task.monthsMax)} Monate`),
  ].filter(Boolean)
  return parts.join(' oder ') || 'Intervall offen'
}

export function dueText(s: TaskState) {
  if (s.status === 'open') return 'Intervall noch nicht eingetragen'
  if (s.status === 'never') return 'Noch keine Durchführung dokumentiert'
  const parts: string[] = []
  if (s.kmLeft !== undefined) parts.push(s.kmLeft >= 0 ? `in ${fmtKm(s.kmLeft)}` : `seit ${fmtKm(-s.kmLeft)} fällig`)
  else if (s.dueKm !== undefined) parts.push(`bei ${fmtKm(s.dueKm)}`)
  if (s.daysLeft !== undefined) parts.push(s.daysLeft >= 0 ? `in ${s.daysLeft} Tagen (${fmtDate(s.dueDate)})` : `seit ${-s.daysLeft} Tagen fällig`)
  return parts.join(' · ')
}
