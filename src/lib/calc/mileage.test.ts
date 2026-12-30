import { describe, expect, it } from 'vitest'
import { addKm, mileagePoints } from './mileage'

describe('Laufleistung', () => {
  it('führt Stände je Tag zusammen und sortiert sie', () => {
    expect(mileagePoints([{ date: '2030-03-01', km: 900 }, { date: '2030-01-01', km: 100 }, { date: '2030-03-01', km: 800 }, { km: 5 }, { date: '2030-02-01' }]))
      .toEqual([{ date: '2030-01-01', km: 100 }, { date: '2030-03-01', km: 900 }])
  })
  it('ersetzt eine Angabe vom selben Tag', () => {
    expect(addKm([{ date: '2030-01-01', km: 900 }], { date: '2030-01-01', km: 90 })).toEqual([{ date: '2030-01-01', km: 90 }])
  })
})
