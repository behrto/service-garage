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
  it('ordnet einen „ca.“-Eintrag ohne Datum auch bei größerer Abweichung zu', () => {
    expect(findSameEntry([old], { category: 'Ölwechsel', km: 12600 })).toBe(old)
    expect(findSameEntry([{ ...old, kmApprox: false }], { category: 'Ölwechsel', km: 12600 })).toBeUndefined()
  })
  it('entfernt erledigte Merkzettel, eigene Notizen bleiben', () => {
    expect(mergeEntry({ ...old, notes: 'Datum und Filter noch unbekannt.' }, {}).notes).toBeUndefined()
    expect(mergeEntry({ ...old, notes: 'Erledigt. Kosten noch einzutragen.' }, {}).notes).toBe('Erledigt.')
  })
  it('ergänzt die Adresse hinter einem vorhandenen Werkstattnamen', () => {
    expect(mergeEntry({ ...old, workshop: 'Muster GmbH' }, { workshop: 'Muster GmbH, Weg 1, 22222 Ort' }).workshop).toBe('Muster GmbH, Weg 1, 22222 Ort')
    expect(mergeEntry({ ...old, workshop: 'Andere' }, { workshop: 'Muster GmbH, Weg 1, 22222 Ort' }).workshop).toBe('Andere')
  })
  it('ergänzt nur Lücken und ersetzt den ungefähren Kilometerstand', () => {
    expect(mergeEntry(old, { title: 'Ölwechsel', km: 12345, cost: 50 })).toMatchObject({ id: 'a', title: 'Mein Wechsel', km: 12345, kmApprox: false, cost: 50 })
  })
})
