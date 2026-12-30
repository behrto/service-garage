import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyAccent, applyCachedAccent } from './theme'

function browser() {
  const store = new Map<string, string>()
  const css = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) })
  vi.stubGlobal('document', { documentElement: { style: { setProperty: (k: string, v: string) => css.set(k, v) } } })
  return { store, css }
}

afterEach(() => vi.unstubAllGlobals())

describe('Akzentfarbe beim Start', () => {
  it('stellt die zuletzt genutzte Farbe wieder her', () => {
    const { css } = browser()
    applyAccent('#2f7cf6')
    css.clear()
    applyCachedAccent()
    expect(css.get('--accent')).toBe('#2f7cf6')
  })
  it('ignoriert fehlende oder ungültige Werte', () => {
    const { store, css } = browser()
    applyCachedAccent()
    store.set('service-garage-accent', 'kaputt')
    applyCachedAccent()
    expect(css.size).toBe(0)
  })
})
