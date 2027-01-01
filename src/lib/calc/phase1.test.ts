import { expect, it } from 'vitest'
import { evaluateTask, evaluateTasks } from './tasks'
import { annualRate } from './mileage'
import type { RecurringTask } from '../../types'

const task: RecurringTask = {
  id: 'a', createdAt: '', updatedAt: '', title: 'Kontrolle', category: 'Reifen',
  priority: 'mittel', once: true, targetKm: 12000, targetDate: '2027-03-01',
}
const context = { currentKm: 11000, annualKm: 18250, today: '2027-01-01', soonKm: 500, soonDays: 14, maintenance: [] }

it('nutzt absolute Ziele und rechnet Kilometer in Tage um', () => {
  expect(evaluateTask(task, context)).toMatchObject({ status: 'ok', kmLeft: 1000, forecast: '2027-01-21' })
  expect(evaluateTask(task, { ...context, currentKm: 12001 }).status).toBe('overdue')
  expect(evaluateTask(task, { ...context, today: '2027-03-02' }).status).toBe('overdue')
})
it('behält Einzelaufgaben ohne Ziel offen', () => {
  expect(evaluateTask({ ...task, targetKm: undefined, targetDate: undefined }, context).status).toBe('open')
})
it('nimmt nur erledigte Einzelaufgaben aus der aktiven Liste', () => {
  const done = { ...task, lastDate: context.today }
  const recurring = { ...done, once: false, months: 2 }
  expect(evaluateTasks([done, recurring], context).map(s => s.dueDate)).toEqual(['2027-03-01'])
})
it('schätzt die Fahrleistung erst ab 30 Tagen mit positivem Zuwachs', () => {
  const start = { date: '2026-01-01', km: 100 }
  expect(annualRate([start, { date: '2026-01-30', km: 1100 }])).toBeUndefined()
  expect(annualRate([start, { date: '2026-01-31', km: 90 }])).toBeUndefined()
  expect(annualRate([start, { date: '2026-01-31', km: 1600 }])).toBe(18250)
})
