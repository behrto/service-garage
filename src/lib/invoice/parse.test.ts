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

describe('Rechnung mit Positionstabelle', () => {
  // Erfundene Werte im Aufbau einer Vertragshändler-Rechnung.
  const text = [
    'xyz Autohandelsgesellschaft mbH - Teststr. 1',
    'Rechnungsdatum: 03.04.2030',
    'Amtl. Kennzeichen Erstzulassung Fahrzeug-Ident.-Nr. Annahmedatum km-Stand',
    'AB-CD 1 01.01.2030 ABCDEFGH123456789 03.04.2030 1234 Berater',
    'Ölwechsel-Service',
    '“206L115562B FILTEREINS 10,00 1,00 Stück #3 10,00',
    'N 0000000 SCHRAUBE 2,00 3,00 Stück #3 6,00',
    'Gesamtbetrag (netto): 100,00',
    'Summe 90,00 10,00 100,00 19,00 119,00',
  ].join('\n')

  it('nimmt brutto, den km-Stand aus der Fahrzeugzeile, Werkstatt und Teile', () => {
    expect(parseInvoice(text)).toMatchObject({
      date: '2030-04-03', km: 1234, cost: 119, workshop: 'xyz Autohandelsgesellschaft mbH',
      oilFilter: '06L115562B', parts: 'FILTEREINS, 3× SCHRAUBE',
    })
  })
})

describe('Adresse der Werkstatt', () => {
  const company = 'Muster Autohaus GmbH'
  it('liest sie aus der Absenderzeile, nicht die des Empfängers', () => {
    const text = `Herrn\nMax Beispiel\nKundenweg 9\n11111 Kundstadt\n${company} · Werkstr. 3 · D-22222 Musterstadt`
    expect(parseInvoice(text).workshop).toBe(`${company}, Werkstr. 3, 22222 Musterstadt`)
  })
  it('liest sie auch untereinander', () => {
    expect(parseInvoice(`Durchgeführt von ${company}\nWerk Straße 3+7\n22222 Musterstadt`).workshop).toBe(`${company}, Werk Straße 3+7, 22222 Musterstadt`)
  })
  it('lässt sie weg, wenn keine beim Namen steht', () => {
    expect(parseInvoice(`${company}\nRechnung\nKundenweg 9\n11111 Kundstadt`).workshop).toBe(company)
  })
})
