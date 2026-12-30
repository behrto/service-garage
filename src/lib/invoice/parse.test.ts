import { describe, expect, it } from 'vitest'
import { parseInvoice } from './parse'

/** Vollständig erfundene Rechnung. Echte Belege gehören nicht ins Repository. */
const sample = `Muster Automobile GmbH
Erstzul. 01.03.2029 Rechnung Datum 05.04.2030
KM-Stand 12.345 Liefer-/Leistungsdatum 05.04.2030
Menge Nummer Bezeichnung Einzel Gesamt
0,50 00000000 Ölwechsel-Service 1 100,00 50,00
2,00 ABC123 SCHRAUBE 1 1,00 2,00
1,00 06L000000X FILTEREINS 1 20,00 20,00
Mobil 1 0W20 entspricht VW Norm 50800/50900, angeliefertes Öl
Motoröl auffüllen, Norm VW 508 00 (0W-20) Füllmenge 5,7 Liter
1 Summe EUR 72,00 19,00 % USt EUR 13,68
Summe EUR 72,00
T O T A L EUR 85,68
Musterbank AG`

describe('Rechnung auslesen', () => {
  it('findet die Werte eines Ölwechsels', () => {
    expect(parseInvoice(sample)).toEqual({
      category: 'Ölwechsel', title: 'Ölwechsel', date: '2030-04-05', km: 12345, cost: 85.68, workshop: 'Muster Automobile GmbH',
      oilBrand: 'Mobil 1', oilSpec: '0W-20', oilApproval: 'VW 508 00 / 509 00', oilAmount: 5.7, oilFilter: '06L000000X',
      parts: '2× SCHRAUBE, FILTEREINS', notes: 'Öl vom Kunden angeliefert.',
    })
  })
  it('erfindet nichts bei unbekanntem Text', () => expect(parseInvoice('Hallo Welt')).toEqual({}))
})
