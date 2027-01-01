/** Sucht in erkanntem Rechnungstext nach Werten für einen Wartungseintrag. Alles sind Vorschläge. */
import type { MaintenanceEntry } from '../../types'

export type InvoiceValues = Partial<Omit<MaintenanceEntry, 'id' | 'createdAt' | 'updatedAt'>>

const DATE = String.raw`(\d{2}\.\d{2}\.\d{4}|\d{4}-\d{2}-\d{2})`
const MONEY = String.raw`(\d{1,3}(?:\.\d{3})*,\d{2})`
const BRANDS: [RegExp, string][] = [
  [/mobil ?1\b/i, 'Mobil 1'], [/castrol/i, 'Castrol'], [/liqui ?moly/i, 'Liqui Moly'], [/\bshell\b/i, 'Shell'], [/\baral\b/i, 'Aral'],
  [/motul/i, 'Motul'], [/ravenol/i, 'Ravenol'], [/totalenergies/i, 'TotalEnergies'], [/\bfuchs\b/i, 'Fuchs'], [/\browe\b/i, 'Rowe'],
]

const toNumber = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'))
const toIso = (s: string) => (s.includes('-') ? s : s.split('.').reverse().join('-'))
const first = (text: string, pattern: string) => new RegExp(pattern, 'i').exec(text)?.[1]

/** Der Bruttobetrag: der größte Betrag, zu dem auch der Nettobetrag (ohne 19 %) auf der Rechnung steht. */
function findGross(text: string) {
  const amounts = [...text.matchAll(new RegExp(String.raw`(?<![\d,.])${MONEY}(?![\d,])`, 'g'))].map((m) => toNumber(m[1]))
  const gross = amounts.filter((b) => b > 0 && amounts.some((n) => Math.abs(n * 1.19 - b) < 0.011))
  if (gross.length) return Math.max(...gross)
}

function findCost(text: string) {
  const gross = findGross(text)
  if (gross !== undefined) return gross
  // Von eindeutig nach allgemein. Bei mehreren Treffern zählt der letzte (Endsumme).
  for (const key of ['rechnungsbetrag|endbetrag|zu zahlen|zahlbetrag', 'gesamtbetrag|gesamtsumme|t ?o ?t ?a ?l', 'brutto', 'summe']) {
    const hits = [...text.matchAll(new RegExp(String.raw`(?:${key})\b[^\d\n]{0,25}${MONEY}(?![\d,]|\s*%)`, 'gi'))]
    if (hits.length) return toNumber(hits[hits.length - 1][1])
  }
}

function findWorkshop(text: string) {
  const names = [...text.matchAll(/([A-Za-zÄÖÜ][A-Za-zÄÖÜäöüß0-9&.\- ]{2,50}?\b(?:GmbH(?: & Co\.? KG)?|mbH|AG|KG|OHG|e\.K\.))(?![A-Za-z])/g)]
    // Wörter vor dem Firmennamen („Durchgeführt von“) und Lesereste abschneiden.
    .map((m) => m[1].trim().replace(/^.*\bvon /, '').replace(/^(?:\S{1,2} )+/, ''))
  const count = (n: string) => names.filter((x) => x === n).length
  // Banken stehen in der Fußzeile und sind nicht die Werkstatt.
  return names.filter((n) => !/bank|sparkasse/i.test(n)).sort((a, b) => count(b) - count(a) || b.length - a.length)[0]
}

/**
 * Straße, PLZ und Ort, die direkt hinter dem Firmennamen stehen (in einer Zeile oder darunter).
 * Nur so bleibt die Anschrift des Empfängers außen vor.
 */
function findAddress(text: string, name: string) {
  const gap = String.raw`[\s,;:|·•+*.\-–—]`
  const street = String.raw`([A-ZÄÖÜ][A-Za-zÄÖÜäöüß. \-]+? ?\d{1,4} ?[a-z]?(?: ?[+\-\/] ?\d{1,4})?)`
  const town = String.raw`(?:D ?- ?)?(\d{5}) +([A-ZÄÖÜ][A-Za-zÄÖÜäöüß\-]+(?: (?:am|an der|im|bei) [A-ZÄÖÜ][A-Za-zÄÖÜäöüß\-]+)?)`
  const pattern = new RegExp(`^${gap}{0,6}${street}${gap}{1,6}${town}`)
  for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) {
    const m = pattern.exec(text.slice(at + name.length, at + name.length + 140))
    if (m) return `${m[1].trim()}, ${m[2]} ${m[3]}`
  }
}

function findParts(text: string) {
  const row = new RegExp(String.raw`^\W*(\d+),\d{2}\s+(?:N\s+)?\S+\s+(.+?)\s+\d\s+${MONEY}\s+${MONEY}\W*$`, 'gm')
  return [...text.matchAll(row)]
    .filter((m) => !/service|arbeit|entsorgung|lohn/i.test(m[2]))
    .map((m) => (Number(m[1]) > 1 ? `${m[1]}× ${m[2]}` : m[2]))
    .concat(
      // Zweites Layout: „BEZEICHNUNG Einzelpreis Menge Stück“
      [...text.matchAll(/(?<![A-ZÄÖÜa-zäöü])([A-ZÄÖÜ]{4,}) +\d+,\d{2} +(\d+),\d{2} *St[üu]ck/g)].map((m) => (Number(m[2]) > 1 ? `${m[2]}× ${m[1]}` : m[1])),
    )
    .join(', ')
}

/** km-Stand mit Beschriftung davor, sonst aus der Fahrzeugzeile „FIN … Annahmedatum km“. */
const findKm = (text: string) =>
  first(text, String.raw`(?:km[- ]?stand|kilometerstand|laufleistung)[^\d\n]{0,10}(\d{1,3}(?:\.\d{3})+|\d{3,7})`) ??
  first(text, String.raw`\b[A-Z0-9]{17}\b.*\d{2}\.\d{2}\.\d{4} +(\d{1,3}(?:\.\d{3})+|\d{3,6})\b`)

export function parseInvoice(text: string): InvoiceValues {
  const v: InvoiceValues = {}
  const date = first(text, String.raw`(?:rechnung\s*s?\s*datum|leistungsdatum|^\s*datum)[^\d\n]{0,25}${DATE}`) ?? first(text, String.raw`datum[^\d\n]{0,25}${DATE}`)
  if (date) v.date = toIso(date)
  const km = findKm(text)
  if (km) v.km = toNumber(km)
  v.cost = findCost(text)
  const workshop = findWorkshop(text)
  v.workshop = workshop && [workshop, findAddress(text, workshop)].filter(Boolean).join(', ')

  if (/ölwechsel|oelwechsel|olwechsel/i.test(text)) Object.assign(v, { category: 'Ölwechsel', title: 'Ölwechsel' })
  else if (/inspektion/i.test(text)) Object.assign(v, { category: 'Inspektion', title: 'Inspektion' })

  if (v.category === 'Ölwechsel' || v.category === 'Inspektion') {
    v.oilBrand = BRANDS.find(([pattern]) => pattern.test(text))?.[1]
    const viscosity = /\b([0O]|5|10|15)W[- ]?(\d{2})\b/i.exec(text)
    if (viscosity) v.oilSpec = `${viscosity[1].replace(/o/i, '0')}W-${viscosity[2]}`
    const norms = new Set([...text.matchAll(/\b(50[2-9]) ?(00)\b/g)].map((m) => `${m[1]} ${m[2]}`))
    // Schreibweise „508 00/509 00“ und „50800/50900“.
    for (const m of text.matchAll(/\/ ?(50[2-9]) ?00\b/g)) norms.add(`${m[1]} 00`)
    if (norms.size) v.oilApproval = `VW ${[...norms].sort().join(' / ')}`
    const amount = first(text, String.raw`(?:füllmenge|fullmenge|ölmenge)[^\d\n]{0,8}(\d{1,2}(?:,\d+)?)\s*(?:l\b|liter)`)
    if (amount) v.oilAmount = toNumber(amount)
    const filterLine = text.split('\n').find((l) => /filtereins|ölfilter|oelfilter/i.test(l))
    v.oilFilter = filterLine && (/\d{2}[A-Z]\d{6}[A-Z]?\b/.exec(filterLine)?.[0] ?? 'erneuert')
    if (/angeliefert/i.test(text)) v.notes = 'Öl vom Kunden angeliefert.'
  }
  v.parts = findParts(text) || undefined
  return Object.fromEntries(Object.entries(v).filter(([, value]) => value !== undefined))
}

/** Rechnungs- oder Belegnummer mit Beschriftung in derselben Zeile. */
export function findInvoiceNumber(text: string): string | undefined {
  const label = String.raw`(?:rechnungs?[ \t]*-?[ \t]*(?:nr|nummer|no)|re\.?-nr|beleg[ \t]*-?[ \t]*(?:nr|nummer)|invoice[ \t]*(?:no|number))`
  for (const m of text.matchAll(new RegExp(String.raw`(?<![a-zäöü])${label}(?![a-zäöü])\.?[ \t]*[:#]?[ \t]*([A-Z0-9][A-Z0-9\-\/_.]*[A-Z0-9])`, 'gi'))) {
    const value = m[1]
    // Ohne Ziffer ist es ein Wort, mit Datumsform das Datum der Nachbarspalte.
    if (value.length >= 3 && /\d/.test(value) && !/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(value)) return value
  }
}
