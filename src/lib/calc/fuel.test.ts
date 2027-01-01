import { expect, it } from 'vitest'
import { fuelStats } from './fuel'
import type { Expense } from '../../types'
import { parseBackup } from '../backup'

const tank = (km: number, liters: number, fill: Expense['fill'] = 'Voll'): Expense => ({
  id: String(km), createdAt: '', updatedAt: '', category: 'Kraftstoff',
  date: '2027-01-01', km, liters, amount: 2 * liters, fill,
})

it('gewichtet nach Strecke und zählt offene Teilfüllungen nur bei den Einkäufen', () => {
  const s = fuelStats([tank(600, 20), tank(100, 50), tank(300, 15, 'Teil'), tank(700, 10), tank(800, 5, 'Teil')])
  expect(s.intervals.get('600')).toEqual({ km: 500, consumption: 7 })
  expect(s).toMatchObject({ consumption: 7.5, per100: 15, distance: 600, price: 2, total: 200, liters: 100 })
})
it('unterbricht bei Lücken und ignoriert fremde und gelöschte Ausgaben', () => {
  for (const gap of [{ fill: undefined }, { km: undefined, date: '2027-01-02' }, { liters: 0 }, { km: 100 }]) {
    const s = fuelStats([tank(100, 40), { ...tank(300, 10), ...gap }, { ...tank(500, 20), date: '2027-01-03' },
      { ...tank(600, 5), deletedAt: 'x' }, { ...tank(700, 8), category: 'Reifen' }])
    expect(s.consumption).toBeUndefined()
    expect(s.total).toBe(140)
  }
})
it('liest alte und neue Backups ohne Änderung der Tankdaten', () => {
  const expenses = [{ ...tank(100, 20), fill: undefined }, { ...tank(500, 30), station: 'Test', fuelType: 'E5' }]
  const backup = JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '', data: { expenses } })
  expect(parseBackup(backup).data.expenses).toEqual(expenses)
})
