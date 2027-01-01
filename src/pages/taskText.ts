import type { TaskState } from '../lib/calc/tasks'
import { fmtDate, fmtKm, fmtNum } from '../lib/format'

export function intervalText({ task }: TaskState) {
  if (task.once) return 'Einmalig'
  const range = (a: number, b?: number) => (b && b !== a ? `${fmtNum(a)}–${fmtNum(b)}` : fmtNum(a))
  const parts = [
    task.kmMin && `alle ${range(task.kmMin, task.kmMax)} km`,
    task.months && (task.months === 1 && !task.monthsMax ? 'monatlich' : `alle ${range(task.months, task.monthsMax)} Monate`),
  ].filter(Boolean)
  return parts.join(' oder ') || 'Intervall offen'
}

/** Fälligkeit nach Kilometern, bei einem Intervallbereich als Spanne. */
export function dueKmText({ dueKm, latestKm }: TaskState) {
  if (dueKm === undefined) return undefined
  return latestKm !== undefined && latestKm !== dueKm ? `${fmtNum(dueKm)}–${fmtKm(latestKm)}` : fmtKm(dueKm)
}

function kmLeftText({ kmLeft = 0, dueKm = 0, latestKm }: TaskState) {
  const span = (latestKm ?? dueKm) - dueKm
  const latestLeft = kmLeft + span
  if (kmLeft > 0) return span ? `in ${fmtNum(kmLeft)}–${fmtKm(latestLeft)}` : `in ${fmtKm(kmLeft)}`
  if (span && latestLeft >= 0) return `jetzt fällig, spätestens in ${fmtKm(latestLeft)}`
  return latestLeft === 0 ? 'jetzt fällig' : `seit ${fmtKm(-latestLeft)} überfällig`
}

export function dueText(s: TaskState) {
  if (s.status === 'open') return s.task.once ? 'Ohne Termin' : 'Intervall noch nicht eingetragen'
  if (s.status === 'never') return 'Noch keine Durchführung dokumentiert'
  const parts: string[] = []
  if (s.kmLeft !== undefined) parts.push(kmLeftText(s))
  else if (s.dueKm !== undefined) parts.push(`bei ${dueKmText(s)}`)
  if (s.daysLeft === 0) parts.push('heute fällig')
  else if (s.daysLeft === 1) parts.push('morgen fällig')
  else if (s.daysLeft === -1) parts.push('seit gestern überfällig')
  else if (s.daysLeft !== undefined) parts.push(s.daysLeft >= 0 ? `in ${s.daysLeft} Tagen (${fmtDate(s.dueDate)})` : `seit ${-s.daysLeft} Tagen fällig`)
  if (s.forecast && (!s.dueDate || s.forecast < s.dueDate)) parts.push(`voraussichtlich ${fmtDate(s.forecast)}`)
  return parts.join(' · ')
}
