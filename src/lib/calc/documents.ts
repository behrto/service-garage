/** Anzeige, Filter und Prüfungen für die Dokumentenliste. */
import { addDays, fmtDate, fmtEur } from '../format'
import { HU_ID } from './hu'
import type { Attachment, DocCategory, DocMeta, Expense, FileLink, LinkTable, MaintenanceEntry, BrakeRecord, CareEntry, Modification, RecurringTask, TireChange, Vehicle, WheelSet } from '../../types'

export const DOC_META_KEYS = ['title', 'category', 'issuer', 'docDate', 'validUntil', 'invoiceNumber', 'amount', 'km', 'tags', 'notes'] as const
export const LARGE_FILE = 3 * 1024 * 1024

export interface LinkSources {
  vehicle: Vehicle
  maintenance: MaintenanceEntry[]
  expenses: Expense[]
  wheelSets: WheelSet[]
  tireChanges: TireChange[]
  brakes: BrakeRecord[]
  care: CareEntry[]
  modifications: Modification[]
  tasks: RecurringTask[]
}

export interface Target extends FileLink {
  label: string
  /** Werte, die ein Dokument ohne eigene Angaben nur zur Anzeige übernimmt. */
  title: string
  category: DocCategory
  date?: string
}

const MAINTENANCE: Record<MaintenanceEntry['category'], DocCategory> = {
  'Ölwechsel': 'Ölwechsel', Inspektion: 'Inspektion', Reparatur: 'Reparaturrechnung', Reifen: 'Reifen und Felgen', Bremsen: 'Wartungsrechnung', 'Zubehör': 'Zubehör', Sonstiges: 'Wartungsrechnung',
}
const EXPENSE: Record<Expense['category'], DocCategory> = {
  Versicherung: 'Versicherung', 'Kfz-Steuer': 'Kfz-Steuer', Kraftstoff: 'Sonstiges', 'Ölwechsel': 'Ölwechsel', Inspektionen: 'Inspektion', Reifen: 'Reifen und Felgen',
  Bremsen: 'Wartungsrechnung', Reparaturen: 'Reparaturrechnung', Fahrzeugpflege: 'Sonstiges', 'Zubehör': 'Zubehör', Umbauten: 'Umbauten', Sonstiges: 'Sonstiges',
}

const key = (l: FileLink) => `${l.table}:${l.id}`

/** Alle Datensätze, die sich verknüpfen lassen. */
export function linkTargets(s: LinkSources): Map<string, Target> {
  const setName = (id: string) => s.wheelSets.find((w) => w.id === id)?.name ?? 'Radsatz'
  const target = (table: LinkTable, id: string, group: string, title: string, category: DocCategory, date?: string, extra?: string): Target =>
    ({ table, id, title, category, date, label: [`${group}: ${title}`, date && fmtDate(date), extra].filter(Boolean).join(' · ') })
  const list: Target[] = [
    target('vehicle', s.vehicle.id, 'Fahrzeug', [s.vehicle.make, s.vehicle.model].filter(Boolean).join(' ') || 'Mein Fahrzeug', 'Fahrzeugunterlagen'),
    ...s.maintenance.map((e) => target('maintenance', e.id, 'Wartung', e.title, MAINTENANCE[e.category], e.date)),
    ...s.expenses.map((e) => target('expenses', e.id, 'Ausgabe', e.category, EXPENSE[e.category], e.date, fmtEur(e.amount))),
    ...s.wheelSets.map((w) => target('wheelSets', w.id, 'Radsatz', w.name, 'Reifen und Felgen', w.boughtDate)),
    ...s.tireChanges.map((c) => target('tireChanges', c.id, 'Reifenwechsel', setName(c.wheelSetId), 'Reifen und Felgen', c.date)),
    ...s.brakes.map((b) => target('brakes', b.id, 'Bremsen', `${b.part} ${b.axle}`, 'Wartungsrechnung', b.date)),
    ...s.care.map((c) => target('care', c.id, 'Pflege', c.type, 'Sonstiges', c.date)),
    ...s.modifications.map((m) => target('modifications', m.id, 'Umbau', m.title, m.category === 'Zubehör' ? 'Zubehör' : 'Umbauten', m.installDate ?? m.purchaseDate)),
    ...s.tasks.map((t) => target('tasks', t.id, 'Aufgabe', t.title, t.id === HU_ID ? 'HU-/AU-Bericht' : 'Sonstiges', t.lastDate ?? t.targetDate)),
  ]
  return new Map(list.map((t) => [key(t), t]))
}

export interface DocView {
  doc: Attachment
  title: string
  category: DocCategory
  date?: string
  /** Nur Verknüpfungen zu noch vorhandenen Datensätzen. */
  links: Target[]
}

export function describeDoc(doc: Attachment, targets: Map<string, Target>): DocView {
  const links = (doc.links ?? []).flatMap((l) => targets.get(key(l)) ?? [])
  const first = links[0]
  return {
    doc,
    links,
    title: doc.title || first?.title || doc.name.replace(/\.[^.]+$/, '') || doc.name,
    category: doc.category ?? first?.category ?? 'Sonstiges',
    date: doc.docDate ?? first?.date,
  }
}

export const docType = (mime: string) => (mime === 'application/pdf' ? 'PDF' : mime.startsWith('image/') ? 'Bild' : 'Andere')

/** Vorwarnzeit wie bei Garantien: mindestens 30 Tage. */
export function validity(validUntil: string | undefined, today: string, soonDays: number) {
  if (!validUntil) return
  if (validUntil < today) return 'Abgelaufen'
  if (validUntil <= addDays(today, Math.max(30, soonDays))) return 'Läuft bald ab'
}

export const DOC_SORTS = ['Neueste zuerst', 'Titel A–Z', 'Größte zuerst'] as const
export type DocSort = (typeof DOC_SORTS)[number]

export interface DocFilter {
  query?: string
  category?: string
  type?: string
  linked?: '' | 'ja' | 'nein'
  expiry?: string
  sort?: DocSort
}

export function filterDocs(views: DocView[], f: DocFilter, today: string, soonDays: number) {
  const words = (f.query ?? '').toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean)
  const day = (v: DocView) => v.date ?? v.doc.createdAt.slice(0, 10)
  const byTitle = (a: DocView, b: DocView) => a.title.localeCompare(b.title, 'de')
  const order: Record<DocSort, (a: DocView, b: DocView) => number> = {
    'Neueste zuerst': (a, b) => day(b).localeCompare(day(a)) || byTitle(a, b),
    'Titel A–Z': byTitle,
    'Größte zuerst': (a, b) => b.doc.size - a.doc.size || byTitle(a, b),
  }
  return views
    .filter((v) => {
      if (f.category && v.category !== f.category) return false
      if (f.type && docType(v.doc.mime) !== f.type) return false
      if (f.linked && (f.linked === 'ja') !== v.links.length > 0) return false
      if (f.expiry && validity(v.doc.validUntil, today, soonDays) !== f.expiry) return false
      const d = v.doc
      const text = [v.title, v.category, d.name, d.issuer, d.invoiceNumber, d.tags, d.notes, ...v.links.map((l) => l.label)].filter(Boolean).join(' ').toLocaleLowerCase('de-DE')
      return words.every((w) => text.includes(w))
    })
    .sort(order[f.sort ?? 'Neueste zuerst'])
}

/** Metadaten ohne Inhalt und Inhalte ohne Metadaten. */
export function findOrphans(docs: Attachment[], fileIds: string[]) {
  const files = new Set(fileIds)
  const known = new Set(docs.map((d) => d.id))
  return { withoutContent: docs.filter((d) => !files.has(d.id)), withoutMeta: fileIds.filter((id) => !known.has(id)) }
}

const OCR_LABELS = { category: 'Kategorie', issuer: 'Aussteller', docDate: 'Dokumentdatum', invoiceNumber: 'Rechnungsnummer', amount: 'Betrag (€)', km: 'Kilometerstand' } as const

export interface Proposal {
  key: keyof typeof OCR_LABELS
  label: string
  value: string | number
  current?: string | number
  /** Vorausgewählt nur, wenn das Feld noch leer ist. */
  checked: boolean
}

export function proposals(doc: DocMeta, found: Partial<Pick<DocMeta, keyof typeof OCR_LABELS>>): Proposal[] {
  return (Object.keys(OCR_LABELS) as (keyof typeof OCR_LABELS)[]).flatMap((k) => {
    const value = found[k]
    if (value === undefined || value === '' || value === doc[k]) return []
    return [{ key: k, label: OCR_LABELS[k], value, current: doc[k], checked: doc[k] === undefined }]
  })
}
