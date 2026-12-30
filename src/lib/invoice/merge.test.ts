import { describe, expect, it } from 'vitest'
import type { MaintenanceEntry } from '../../types'
import { findSameEntry, mergeEntry } from './merge'

const old: MaintenanceEntry = { id: 'a', createdAt: '', updatedAt: '', title: 'Mein Wechsel', category: 'Ölwechsel', km: 12300, kmApprox: true }

describe('Vorhandener Eintrag', () => {
  it('erkennt denselben Termin', () => {
    expect(findSameEntry([old], { category: 'Ölwechsel', km: 12345 })).toBe(old)
    expect(findSameEntry([old], { category: 'Ölwechsel', km: 22000 })).toBeUndefined()
    expect(findSameEntry([old], { category: 'Inspektion', km: 12300 })).toBeUndefined()
  })
  it('ergänzt nur Lücken und ersetzt den ungefähren Kilometerstand', () => {
    expect(mergeEntry(old, { title: 'Ölwechsel', km: 12345, cost: 50 })).toMatchObject({ id: 'a', title: 'Mein Wechsel', km: 12345, kmApprox: false, cost: 50 })
  })
})
