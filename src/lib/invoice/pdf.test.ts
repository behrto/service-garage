import { describe, expect, it } from 'vitest'
import { buildPdf, scanName } from './pdf'

describe('Scan-PDF', () => {
  it('heißt wie das Ereignis mit Datum', () => {
    expect(scanName('Ölwechsel', '2030-01-31')).toBe('Ölwechsel_2030-01-31.pdf')
    expect(scanName('HU/AU', undefined)).toBe('HU-AU.pdf')
    expect(scanName(' ', '2030-01-31')).toBe('Scan_2030-01-31.pdf')
  })
  it('hat je Foto eine Seite und ein gültiges Inhaltsverzeichnis', () => {
    const page = { jpeg: new Uint8Array([255, 216, 255, 217]), width: 100, height: 200 }
    const text = new TextDecoder('latin1').decode(buildPdf([page, page]))
    expect(text).toContain('/Count 2')
    expect(text).toContain('/MediaBox [0 0 595 1190]')
    const xref = Number(/startxref\n(\d+)/.exec(text)![1])
    expect(text.slice(xref, xref + 4)).toBe('xref')
    const offsets = [...text.matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]))
    expect(offsets).toHaveLength(8)
    offsets.forEach((offset, i) => expect(text.slice(offset).startsWith(`${i + 1} 0 obj`)).toBe(true))
  })
})
