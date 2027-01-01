import { addMonths } from '../format'
import type { Expense } from '../../types'

export const INTERVAL_MONTHS = { monatlich: 1, vierteljährlich: 3, halbjährlich: 6, jährlich: 12 }

export function schedule(e: Pick<Expense, 'date' | 'interval' | 'endDate' | 'amount'>, asOf: string) {
  const dates: string[] = []
  const step = e.interval && INTERVAL_MONTHS[e.interval]
  if (!step) return { dates }
  // Termine immer vom ersten Fälligkeitstag ableiten, auch nach einem kurzen Februar.
  let due = e.date
  while (due <= asOf && (!e.endDate || due <= e.endDate)) {
    dates.push(due)
    due = addMonths(e.date, dates.length * step)
  }
  return {
    dates,
    next: e.endDate && due > e.endDate ? undefined : due,
    monthly: e.amount / step,
    annual: e.amount * (12 / step),
  }
}
