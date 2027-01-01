import { addDays } from '../format'
import type { CostCategory, Expense, MaintenanceEntry, Modification, RecurringTask } from '../../types'
import type { CostItem } from './costs'

export interface LinkSources {
  maintenance: MaintenanceEntry[]
  expenses: Expense[]
}

/** Geplant und bestellt: noch keine Ausgabe, nur eine geplante Investition. */
export const isPlanned = (m: Pick<Modification, 'status'>) => m.status === 'Geplant' || m.status === 'Bestellt'

const sum = (values: (number | undefined)[]) => values.reduce<number>((a, v) => a + (v ?? 0), 0)
const known = (values: (number | undefined)[]) => (values.some((v) => v !== undefined) ? sum(values) : undefined)

/** Noch vorhandene verknüpfte Datensätze mit ihrem Betrag. */
export function linkedRecords(m: Modification, s: LinkSources) {
  const ids = new Set(m.linkedIds ?? [])
  return [
    ...s.maintenance.filter((e) => ids.has(e.id) && !e.deletedAt).map((e) => ({ id: e.id, amount: e.cost })),
    ...s.expenses.filter((e) => ids.has(e.id) && !e.deletedAt && !e.interval).map((e) => ({ id: e.id, amount: e.amount as number | undefined })),
  ]
}

const proceeds = (m: Modification) =>
  m.status === 'Verkauft' ? { amount: m.soldPrice, date: m.soldDate, label: 'Verkauf' }
    : m.status === 'Retourniert' ? { amount: m.refund, date: m.refundDate, label: 'Erstattung' }
      : undefined

export function modCosts(m: Modification, s: LinkSources) {
  const linked = linkedRecords(m, s)
  const own = linked.length ? [m.otherCost] : [m.price, m.installCost, m.otherCost]
  const linkedSum = known(linked.map((l) => l.amount))
  const total = known([...own, ...linked.map((l) => l.amount)])
  const back = proceeds(m)
  return {
    linked: linked.length,
    linkedSum,
    /** Kosten ohne Abzug von Erlösen. Fehlt, wenn kein Betrag bekannt ist. */
    total,
    proceeds: back?.amount,
    proceedsLabel: back?.label,
    net: total === undefined && back?.amount === undefined ? undefined : (total ?? 0) - (back?.amount ?? 0),
    /** Ein Betrag fehlt, die Summe ist nur eine Untergrenze bzw. unsicher. */
    incomplete: (linked.length ? linked.some((l) => l.amount === undefined) : m.price === undefined) || (back !== undefined && back.amount === undefined),
  }
}

/** Nur für die Summenhinweise: Geplantes zählt nicht zu den Ausgaben. */
export const incompleteCosts = (m: Modification, s: LinkSources) => !isPlanned(m) && modCosts(m, s).incomplete

const costCategory = (m: Modification): CostCategory => (m.category === 'Zubehör' ? 'Zubehör' : 'Umbauten')

/**
 * Eigene Posten eines Umbaus. Verknüpfte Ausgaben und Wartungen zählen dort, wo sie erfasst sind;
 * Kaufpreis und Einbaukosten entfallen dann, damit nichts doppelt zählt.
 */
export function modCostItems(m: Modification, s: LinkSources): CostItem[] {
  if (isPlanned(m)) return []
  const items: CostItem[] = []
  const add = (amount: number | undefined, date: string | undefined, label: string) => {
    if (amount !== undefined) items.push({ amount, date, category: costCategory(m), label })
  }
  const installed = m.installDate ?? m.purchaseDate
  if (!linkedRecords(m, s).length) {
    add(m.price, m.purchaseDate, m.title)
    add(m.installCost, installed, `Einbau ${m.title}`)
  }
  add(m.otherCost, installed, `Weitere Kosten ${m.title}`)
  const back = proceeds(m)
  if (back?.amount !== undefined) add(-back.amount, back.date, `${back.label} ${m.title}`)
  return items
}

/** Frühestens 30 Tage vor Ablauf, sonst nach der eingestellten Vorwarnzeit. */
export const warrantyExpiring = (m: Modification, today: string, soonDays: number) =>
  Boolean(m.warrantyEnd) && m.status !== 'Verkauft' && m.status !== 'Retourniert' &&
  m.warrantyEnd! >= today && m.warrantyEnd! <= addDays(today, Math.max(30, soonDays))

export const registrationOpen = (m: Modification) => m.status === 'Verbaut' && m.regRequired === 'Ja' && m.registered !== 'Ja'

export function modStats(s: LinkSources & { modifications: Modification[] }, today: string, soonDays: number) {
  const mods = s.modifications
  const planned = mods.filter(isPlanned)
  // Ein Datensatz, der an mehreren Umbauten hängt, zählt nur einmal.
  const linked = new Map(mods.flatMap((m) => linkedRecords(m, s)).map((l) => [l.id, l.amount]))
  const plannedOwn = planned.map((m) => (linkedRecords(m, s).length ? m.otherCost ?? 0 : known([m.price, m.installCost, m.otherCost])))
  return {
    spent: sum([...mods.flatMap((m) => modCostItems(m, s)).map((i) => i.amount), ...linked.values()]),
    spentIncomplete: mods.some((m) => incompleteCosts(m, s)),
    planned: planned.length,
    plannedSum: sum(plannedOwn),
    plannedIncomplete: planned.some((m) => !linkedRecords(m, s).length && m.price === undefined),
    installed: mods.filter((m) => m.status === 'Verbaut').length,
    openRegistrations: mods.filter(registrationOpen).length,
    expiring: mods.filter((m) => warrantyExpiring(m, today, soonDays)).length,
  }
}

// --- Automatische Aufgaben ---

const TASK_KINDS = ['eintragung', 'garantie', 'einbau', 'nachkontrolle'] as const
type TaskKind = (typeof TASK_KINDS)[number]

export const taskIds = (modId: string) => TASK_KINDS.map((k) => `mod-${modId}-${k}`)

function wantedTask(kind: TaskKind, m: Modification, today: string, exists: boolean): { title: string; date?: string } | undefined {
  if (m.noAutoTasks || m.deletedAt) return
  if (kind === 'eintragung') return registrationOpen(m) ? { title: `Eintragung: ${m.title}` } : undefined
  if (kind === 'einbau') {
    const waiting = isPlanned(m) || m.status === 'Gekauft'
    return waiting && m.plannedDate ? { title: `Einbau: ${m.title}`, date: m.plannedDate } : undefined
  }
  if (kind === 'nachkontrolle') return m.status === 'Verbaut' && m.checkDate ? { title: `Nachkontrolle: ${m.title}`, date: m.checkDate } : undefined
  // Für längst abgelaufene Garantien entsteht keine neue Aufgabe.
  const active = m.status !== 'Verkauft' && m.status !== 'Retourniert' && m.warrantyEnd && (exists || m.warrantyEnd >= today)
  return active ? { title: `Garantie läuft ab: ${m.title}`, date: m.warrantyEnd } : undefined
}

const isEdited = (t: RecurringTask) =>
  t.title !== t.autoTitle || t.targetDate !== t.autoDate || t.targetKm !== undefined || t.lastDate !== undefined || t.lastKm !== undefined ||
  Boolean(t.notes) || t.priority !== 'mittel' || t.category !== 'Umbauten' || !t.once

/**
 * Liefert die Aufgaben, die gespeichert werden müssen. Vom Nutzer gelöschte bleiben gelöscht,
 * bearbeitete und erledigte bleiben unverändert. `mod` fehlt, wenn der Umbau gelöscht wurde.
 */
export function syncModTasks(modId: string, mod: Modification | undefined, existing: RecurringTask[], today: string, now: string): RecurringTask[] {
  return TASK_KINDS.flatMap((kind): RecurringTask[] => {
    const id = `mod-${modId}-${kind}`
    let old = existing.find((t) => t.id === id)
    if (old?.deletedAt && !old.autoRemoved) return []
    if (old?.autoRemoved) old = undefined
    const want = mod && wantedTask(kind, mod, today, Boolean(old))
    if (old && isEdited(old)) return []
    if (!want) return old ? [{ ...old, deletedAt: now, updatedAt: now, autoRemoved: true }] : []
    if (old && old.title === want.title && old.targetDate === want.date) return []
    return [{
      id, sourceId: modId, once: true, category: 'Umbauten', priority: 'mittel',
      title: want.title, autoTitle: want.title, targetDate: want.date, autoDate: want.date,
      createdAt: old?.createdAt ?? now, updatedAt: now,
    }]
  })
}

// --- Oberfläche ---

/** Nur http und https; alles andere wird weder gespeichert noch verlinkt. */
export function safeLink(link: string | undefined): string | undefined {
  if (!link || !/^https?:\/\//i.test(link.trim())) return
  try {
    return new URL(link.trim()).href
  } catch {
    return
  }
}

export const MOD_SORTS = ['Neueste zuerst', 'Bezeichnung A–Z', 'Höchste Kosten', 'Kategorie'] as const
export type ModSort = (typeof MOD_SORTS)[number]

export const modDate = (m: Modification) => m.installDate ?? m.purchaseDate ?? m.plannedDate

export function filterMods(mods: Modification[], s: LinkSources, { query = '', category = '', status = '', sort = 'Neueste zuerst' as ModSort }) {
  const words = query.toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean)
  const cost = new Map(mods.map((m) => [m.id, modCosts(m, s).total ?? -1]))
  const byName = (a: Modification, b: Modification) => a.title.localeCompare(b.title, 'de')
  const order: Record<ModSort, (a: Modification, b: Modification) => number> = {
    'Neueste zuerst': (a, b) => (modDate(b) ?? '').localeCompare(modDate(a) ?? '') || byName(a, b),
    'Bezeichnung A–Z': byName,
    'Höchste Kosten': (a, b) => cost.get(b.id)! - cost.get(a.id)! || byName(a, b),
    Kategorie: (a, b) => a.category.localeCompare(b.category, 'de') || byName(a, b),
  }
  return mods
    .filter((m) => {
      if ((category && m.category !== category) || (status && m.status !== status)) return false
      const text = [m.title, m.maker, m.model, m.partNumber, m.vendor, m.workshop, m.place, m.category, m.notes].filter(Boolean).join(' ').toLocaleLowerCase('de-DE')
      return words.every((w) => text.includes(w))
    })
    .sort(order[sort])
}

export interface HistoryEvent {
  id: string
  date?: string
  event: string
  mod: Modification
}

/** Alle datierten Schritte, neueste zuerst. Umbauten ohne Datum stehen am Ende. */
export function history(mods: Modification[]): HistoryEvent[] {
  return mods
    .flatMap((m) => {
      const steps: [string, string | undefined][] = [
        ['Gekauft', m.purchaseDate],
        ['Eingebaut', m.installDate],
        ['Eingetragen', m.registered === 'Ja' ? m.registeredDate : undefined],
        ['Verkauft', m.status === 'Verkauft' ? m.soldDate : undefined],
        ['Retourniert', m.status === 'Retourniert' ? m.refundDate : undefined],
      ]
      const dated = steps.filter(([, date]) => date).map(([event, date]) => ({ id: `${m.id}-${event}`, date, event, mod: m }))
      return dated.length ? dated : [{ id: m.id, date: undefined, event: m.status, mod: m }]
    })
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}
