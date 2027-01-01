import type { MaintenanceEntry, RecurringTask } from '../../types'
import { addDays, addMonths, daysBetween } from '../format'
import { lastOilChange } from './oil'

export type TaskStatus = 'overdue' | 'soon' | 'ok' | 'never' | 'open'

export const STATUS_LABEL: Record<TaskStatus, string> = {
  overdue: 'Überfällig',
  soon: 'Demnächst fällig',
  ok: 'In Ordnung',
  never: 'Noch nie dokumentiert',
  open: 'Intervall offen',
}

export interface TaskState {
  task: RecurringTask
  status: TaskStatus
  lastDate?: string
  lastKm?: number
  dueKm?: number
  latestKm?: number
  dueDate?: string
  latestDate?: string
  kmLeft?: number
  daysLeft?: number
  /** Geschätztes Fälligkeitsdatum aus Kilometern und Jahresfahrleistung. */
  forecast?: string
}

export interface Context {
  today: string
  currentKm?: number
  annualKm?: number
  soonKm: number
  soonDays: number
  maintenance: MaintenanceEntry[]
}

/** Bei kurzen Intervallen wird die Vorwarnzeit verkürzt. */
export const shortKm = (soonKm: number, intervalKm?: number) => Math.min(soonKm, (intervalKm ?? Infinity) * 0.2)
export const shortDays = (soonDays: number, months?: number) => Math.min(soonDays, Math.round((months ?? Infinity) * 30 * 0.25))

export function evaluateTask(task: RecurringTask, ctx: Context): TaskState {
  const oil = task.linkOil ? lastOilChange(ctx.maintenance) : undefined
  // Manuell abgehakte und in der Historie erfasste Durchführung: die neuere zählt.
  const oilIsNewer = oil && ((oil.km ?? -1) > (task.lastKm ?? -1) || (oil.date ?? '') > (task.lastDate ?? ''))
  const lastDate = oilIsNewer ? oil.date : task.lastDate
  const lastKm = oilIsNewer ? oil.km : task.lastKm
  const s: TaskState = { task, status: 'open', lastDate, lastKm }
  if (task.once || task.key === 'hu') {
    s.dueDate = s.latestDate = task.targetDate
    s.dueKm = s.latestKm = task.targetKm
    if (s.dueDate) s.daysLeft = daysBetween(ctx.today, s.dueDate)
    if (s.dueKm !== undefined && ctx.currentKm !== undefined) s.kmLeft = s.dueKm - ctx.currentKm
    if (!s.dueDate && s.dueKm === undefined) return s
  } else if (!task.kmMin && !task.months) return s

  if (!task.once && task.kmMin && lastKm !== undefined) {
    s.dueKm = lastKm + task.kmMin
    s.latestKm = lastKm + (task.kmMax ?? task.kmMin)
    if (ctx.currentKm !== undefined) s.kmLeft = s.dueKm - ctx.currentKm
  }
  if (!task.once && task.months && lastDate) {
    s.dueDate = addMonths(lastDate, task.months)
    s.latestDate = addMonths(lastDate, task.monthsMax ?? task.months)
    s.daysLeft = daysBetween(ctx.today, s.dueDate)
  }
  if (s.dueKm === undefined && s.dueDate === undefined) return { ...s, status: 'never' }

  if (s.kmLeft !== undefined && s.kmLeft > 0 && ctx.annualKm && ctx.annualKm > 0) {
    const days = Math.round(s.kmLeft * 365 / ctx.annualKm)
    if (days < 36500) s.forecast = addDays(ctx.today, days)
  }

  const soonKm = shortKm(ctx.soonKm, task.kmMin)
  const soonDays = shortDays(ctx.soonDays, task.months)
  const overdue =
    (s.latestKm !== undefined && ctx.currentKm !== undefined && ctx.currentKm > s.latestKm) ||
    (s.latestDate !== undefined && ctx.today > s.latestDate)
  const soon = (s.kmLeft !== undefined && s.kmLeft <= soonKm) || (s.daysLeft !== undefined && s.daysLeft <= soonDays)
  s.status = overdue ? 'overdue' : soon ? 'soon' : 'ok'
  return s
}

const ORDER: TaskStatus[] = ['overdue', 'soon', 'never', 'ok', 'open']
const urgency = (s: TaskState) => Math.min(s.daysLeft ?? Infinity, s.forecast && s.kmLeft !== undefined ? s.kmLeft / 50 : Infinity)

export const evaluateTasks = (tasks: RecurringTask[], ctx: Context) =>
  tasks.filter(t => !t.once || !t.lastDate).map((t) => evaluateTask(t, ctx)).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || urgency(a) - urgency(b))

const GEARBOX_TITLES = ['Getriebe-Service', 'DSG-Service']

/** Die Standard-Getriebeaufgabe heißt nur bei einem DSG „DSG-Service“. Eigene Titel bleiben erhalten. */
export const gearboxTitle = (task: RecurringTask, transmission?: string): RecurringTask =>
  task.key === 'dsg' && GEARBOX_TITLES.includes(task.title)
    ? { ...task, title: /dsg/i.test(transmission ?? '') ? 'DSG-Service' : 'Getriebe-Service' }
    : task
