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

function findCost(text: string) {
  // Von eindeutig nach allgemein. Bei mehreren Treffern zählt der letzte (Endsumme).
  for (const key of ['rechnungsbetrag|endbetrag|zu zahlen|zahlbetrag', 'gesamtbetrag|gesamtsumme|t ?o ?t ?a ?l', 'brutto', 'summe']) {
    const hits = [...text.matchAll(new RegExp(String.raw`(?:${key})\b[^\d\n]{0,25}${MONEY}(?![\d,]|\s*%)`, 'gi'))]
    if (hits.length) return toNumber(hits[hits.length - 1][1])
  }
}

function findWorkshop(text: string) {
  const names = [...text.matchAll(/([A-ZÄÖÜ][A-Za-zÄÖÜäöüß0-9&.\- ]{2,50}?\b(?:GmbH(?: & Co\.? KG)?|AG|KG|OHG|e\.K\.))(?![A-Za-z])/g)].map((m) => m[1].trim())
  const count = (n: string) => names.filter((x) => x === n).length
  // Banken stehen in der Fußzeile und sind nicht die Werkstatt.
  return names.filter((n) => !/bank|sparkasse/i.test(n)).sort((a, b) => count(b) - count(a) || b.length - a.length)[0]
}

function findParts(text: string) {
  const row = new RegExp(String.raw`^\W*(\d+),\d{2}\s+(?:N\s+)?\S+\s+(.+?)\s+\d\s+${MONEY}\s+${MONEY}\W*$`, 'gm')
  return [...text.matchAll(row)]
    .filter((m) => !/service|arbeit|entsorgung|lohn/i.test(m[2]))
    .map((m) => (Number(m[1]) > 1 ? `${m[1]}× ${m[2]}` : m[2]))
    .join(', ')
}

export function parseInvoice(text: string): InvoiceValues {
  const v: InvoiceValues = {}
  const date = first(text, String.raw`(?:rechnung\s*s?\s*datum|leistungsdatum|^\s*datum)[^\d\n]{0,25}${DATE}`) ?? first(text, String.raw`datum[^\d\n]{0,25}${DATE}`)
  if (date) v.date = toIso(date)
  const km = first(text, String.raw`(?:km[- ]?stand|kilometerstand|laufleistung)[^\d\n]{0,10}(\d{1,3}(?:\.\d{3})+|\d{3,7})`)
  if (km) v.km = toNumber(km)
  v.cost = findCost(text)
  v.workshop = findWorkshop(text)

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
    v.oilFilter = filterLine && (/\b\d{2}[A-Z]\d{6}[A-Z]?\b/.exec(filterLine)?.[0] ?? 'erneuert')
    if (/angeliefert/i.test(text)) v.notes = 'Öl vom Kunden angeliefert.'
  }
  v.parts = findParts(text) || undefined
  return Object.fromEntries(Object.entries(v).filter(([, value]) => value !== undefined))
}
