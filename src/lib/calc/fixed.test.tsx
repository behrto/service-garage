import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { schedule } from './fixed'
import { collectCosts, summarize } from './costs'
import { parseBackup } from '../backup'
import { sheets } from '../export'
import { DataContext, type Data } from '../../hooks/useData'
import Costs from '../../pages/Costs'
import type { Expense } from '../../types'

const plan: Expense = { id: '1', createdAt: '', updatedAt: '', category: 'Versicherung', date: '2024-01-31', interval: 'monatlich', amount: 50 }
const data = { maintenance: [], tireChanges: [], care: [], brakes: [], expenses: [plan], vehicle: {}, wheelSets: [], measurements: [], tasks: [], modifications: [] } as unknown as Data

it('behält den Monatstag nach Februar und schließt den letzten Tag ein', () => {
  expect(schedule(plan, '2024-01-01')).toMatchObject({ dates: [], next: plan.date })
  expect(schedule({ ...plan, endDate: '2024-03-31' }, '2024-04-30')).toEqual({
    dates: ['2024-01-31', '2024-02-29', '2024-03-31'], next: undefined, annual: 600, monthly: 50,
  })
  expect(schedule({ ...plan, interval: 'halbjährlich' }, plan.date).next).toBe('2024-07-31')
})
it('berücksichtigt nur fällige Raten und zählt einzelne Ausgaben einmal', () => {
  const asOf = '2024-04-30'
  const items = collectCosts({ ...data, expenses: [
    { ...plan, interval: 'vierteljährlich' },
    { ...plan, category: 'Kfz-Steuer', interval: 'jährlich', amount: 180 },
    { ...plan, category: 'Kraftstoff', interval: undefined, amount: 40 },
  ] }, asOf)
  expect(summarize(items, asOf, 1000)).toMatchObject({ total: 320, thisMonth: 50, perKm: 0.32, fuel: 40, service: 0 })
})
it('exportiert jeden Plan einmal und prüft das Enddatum beim Import', () => {
  const rows = sheets(data)
  expect(rows.find(s => s.name === 'Fixkosten')?.rows).toEqual([plan])
  expect(rows.find(s => s.name === 'Ausgaben')?.rows).toEqual([])
  const backup = (e: Expense) => JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '', data: { expenses: [e] } })
  expect(parseBackup(backup(plan)).data.expenses).toEqual([plan])
  expect(() => parseBackup(backup({ ...plan, endDate: '2023-01-01' }))).toThrow()
})
it('zeigt Plan und Fälligkeit in der Kostenansicht', () => {
  const html = renderToStaticMarkup(<DataContext.Provider value={data}><Costs /></DataContext.Provider>)
  expect(html).toContain('Nächste Fälligkeit')
  expect(html).toContain('Versicherung ·')
})
