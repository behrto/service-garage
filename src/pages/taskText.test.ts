import { describe, expect, it } from 'vitest'
import type { TaskState } from '../lib/calc/tasks'
import { dueKmText, dueText } from './taskText'

const state = (kmLeft: number, latestKm = 32000): TaskState => ({
  task: { id: 't', createdAt: '', updatedAt: '', title: 'Ölwechsel', category: 'Motor', priority: 'hoch' },
  status: 'ok', dueKm: 30000, latestKm, kmLeft,
})

describe('Kilometer-Spanne', () => {
  it('zeigt die Spanne oder bei festem Intervall einen Wert', () => {
    expect(dueKmText(state(10000))).toBe('30.000–32.000 km')
    expect(dueKmText(state(10000, 30000))).toBe('30.000 km')
  })
  it('beschreibt den Abstand vor, in und nach der Spanne', () => {
    expect(dueText(state(10000))).toBe('in 10.000–12.000 km')
    expect(dueText(state(-500))).toBe('jetzt fällig, spätestens in 1.500 km')
    expect(dueText(state(-2300))).toBe('seit 300 km überfällig')
  })
})
