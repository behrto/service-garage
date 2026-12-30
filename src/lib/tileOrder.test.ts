import { describe, expect, it } from 'vitest'
import { reconcileOrder } from './tileOrder'

describe('Reihenfolge der Kacheln', () => {
  const all = ['a', 'b', 'c'] as const
  it('nutzt ohne Vorgabe die Standardreihenfolge', () => {
    expect(reconcileOrder(undefined, all)).toEqual(['a', 'b', 'c'])
  })
  it('behält die eigene Anordnung, ergänzt neue und verwirft unbekannte', () => {
    expect(reconcileOrder(['c', 'x', 'a'], all)).toEqual(['b', 'c', 'a'])
  })
})
