/** Alle Fristen der aktiven Fahrzeuge. Rechnet nichts neu, was es schon gibt; jede Frist erscheint genau einmal. */
import { addDays, daysBetween, fmtDate, fmtKm } from '../format'
import type { Attachment, Expense, LinkTable, MaintenanceEntry, Modification, RecurringTask, ReminderKind, Settings, TireChange, TireMeasurement, Vehicle, WheelSet } from '../../types'
import { INTERVAL_MONTHS, schedule } from './fixed'
import { taskContext } from './garage'
import { registrationOpen } from './modifications'
import { evaluateTask, gearboxTitle, shortDays, shortKm } from './tasks'
import { LEGAL_TREAD, setMileage, treadLimit, wear, wheelIntervals } from './tires'
import { isActive, ownerOf, vehicleLabel } from './vehicles'

export const KIND_LABEL: Record<ReminderKind, string> = {
  oil: 'Ölwechsel', inspection: 'Inspektion', maintenance: 'Wartungsaufgaben', hu: 'HU/AU', tireChange: 'Reifenwechsel', tread: 'Profiltiefe',
  insurance: 'Versicherung', tax: 'Kfz-Steuer', warranty: 'Garantieablauf', document: 'Dokumentenablauf', registration: 'Eintragungen', own: 'Eigene Aufgaben',
}
/** Arten, bei denen auch eine Vorwarnung in Kilometern sinnvoll ist. */
export const KM_KINDS: ReminderKind[] = ['oil', 'inspection', 'maintenance', 'tread', 'own']

export type Stage = 'overdue' | 'soon' | 'open' | 'later'

export interface Reminder {
  /** Bleibt gleich, solange es dieselbe Frist ist. Enthält keine persönlichen Angaben. */
  id: string
  kind: ReminderKind
  vehicleId: string
  vehicle: string
  title: string
  /** Für Systemhinweise und Kalender: ohne Kennzeichen, FIN und Rechnungsnummern. */
  publicTitle: string
  publicVehicle: string
  stage: Stage
  date?: string
  daysLeft?: number
  km?: number
  kmLeft?: number
  /** Aus Kilometern geschätzter Termin. */
  estimate?: string
  /** Vorwarnung in Tagen. */
  leadDays: number
  /** Ändert sich, sobald sich die Frist ändert. */
  signature: string
  link: string
}

export interface ReminderSources {
  vehicle: Vehicle[]
  /** Einschließlich gelöschter: Eine gelöschte Aufgabe eines Umbaus bleibt stumm. */
  tasks: RecurringTask[]
  maintenance: MaintenanceEntry[]
  wheelSets: WheelSet[]
  tireChanges: TireChange[]
  measurements: TireMeasurement[]
  expenses: Expense[]
  modifications: Modification[]
  attachments: Attachment[]
}

type ReminderConfig = Pick<Settings, 'soonKm' | 'soonDays' | 'treadSummer' | 'treadWinter' | 'reminders'>

interface Found extends Omit<Reminder, 'vehicle' | 'vehicleId' | 'publicVehicle' | 'publicTitle' | 'signature' | 'daysLeft'> {
  publicTitle?: string
  signature?: string
  /** Datensatz, zu dem die Frist gehört. */
  record?: { table: LinkTable; id: string }
}

export const dateStage = (date: string, today: string, leadDays: number): Stage =>
  date < today ? 'overdue' : daysBetween(today, date) <= leadDays ? 'soon' : 'later'

const inYear = (year: number, monthDay: string) => {
  const [month, day] = monthDay.split('-').map(Number)
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1, Math.min(day, last))).toISOString().slice(0, 10)
}
export const nextOn = (monthDay: string, from: string) => {
  const here = inYear(+from.slice(0, 4), monthDay)
  return here >= from ? here : inYear(+from.slice(0, 4) + 1, monthDay)
}
const lastOn = (monthDay: string, until: string) => {
  const here = inYear(+until.slice(0, 4), monthDay)
  return here <= until ? here : inYear(+until.slice(0, 4) - 1, monthDay)
}

export const SUMMER_FROM = '04-01'
export const WINTER_FROM = '10-15'
/** Wer so kurz vor dem Stichtag schon gewechselt hat, ist nicht „überfällig“. */
const EARLY_DAYS = 60

/** Stichtag für den nächsten Wechsel, je nachdem welche Saison montiert ist. */
export function tireDeadline(mounted: 'Sommer' | 'Winter', today: string, summerFrom = SUMMER_FROM, winterFrom = WINTER_FROM) {
  const from = { Sommer: summerFrom, Winter: winterFrom }
  const target = mounted === 'Sommer' ? 'Winter' : 'Sommer'
  const current = lastOn(summerFrom, today) > lastOn(winterFrom, today) ? 'Sommer' : 'Winter'
  if (current === mounted) return { target, date: nextOn(from[target], today) }
  const early = nextOn(from[mounted], today)
  return { target, date: daysBetween(today, early) <= EARLY_DAYS ? nextOn(from[target], early) : lastOn(from[target], today) }
}

const taskKind = (t: RecurringTask): ReminderKind =>
  t.key === 'hu' ? 'hu'
    : t.linkOil || t.key === 'oil-change' ? 'oil'
      : t.sourceId ? (t.id.endsWith('-eintragung') ? 'registration' : t.id.endsWith('-garantie') ? 'warranty' : 'own')
        : /inspektion/i.test(`${t.title} ${t.category}`) ? 'inspection'
          : t.key ? 'maintenance' : 'own'

const taskLink = (kind: ReminderKind) => (kind === 'hu' ? '/' : '/aufgaben')

function forVehicle(vehicle: Vehicle, all: ReminderSources, settings: ReminderConfig, today: string): Found[] {
  const own = <T extends { vehicleId?: string; deletedAt?: string }>(rows: T[]) => rows.filter((r) => ownerOf(r) === vehicle.id && !r.deletedAt)
  const id = (source: string) => `${vehicle.id}|${source}`
  const rule = (kind: ReminderKind) => settings.reminders?.kinds?.[kind] ?? {}
  const days = (kind: ReminderKind) => rule(kind).days ?? settings.soonDays
  const out: Found[] = []

  // Aufgaben, einschließlich HU, Ölwechsel und den Aufgaben aus Umbauten.
  const mods = own(all.modifications)
  const context = taskContext(vehicle, own(all.maintenance), settings, today)
  for (const task of own(all.tasks).map((t) => gearboxTitle(t, vehicle.transmission))) {
    if (task.once && task.lastDate) continue
    const s = evaluateTask(task, context)
    const kind = taskKind(task)
    const mod = task.sourceId ? mods.find((m) => m.id === task.sourceId) : undefined
    const base = {
      id: id(`tasks:${task.id}`), kind, title: task.title, link: mod ? '/umbauten' : taskLink(kind),
      record: mod ? { table: 'modifications' as const, id: mod.id } : { table: 'tasks' as const, id: task.id },
    }
    if (s.dueDate === undefined && s.dueKm === undefined) {
      // Eintragungen haben kein Datum.
      if (kind === 'registration' && mod && registrationOpen(mod)) out.push({ ...base, stage: 'open', leadDays: days(kind), signature: mod.installDate ?? '' })
      continue
    }
    const leadDays = rule(kind).days ?? shortDays(settings.soonDays, task.once ? undefined : task.months)
    const leadKm = rule(kind).km ?? shortKm(settings.soonKm, task.once ? undefined : task.kmMin)
    const soon = (s.daysLeft !== undefined && s.daysLeft <= leadDays) || (s.kmLeft !== undefined && s.kmLeft <= leadKm)
    out.push({
      ...base, leadDays, stage: s.status === 'overdue' ? 'overdue' : soon ? 'soon' : 'later',
      date: s.dueDate, km: s.dueKm, kmLeft: s.kmLeft, estimate: s.forecast,
    })
  }

  // Umbauten ohne eigene Aufgabe. Vom Nutzer gelöschte Aufgaben bleiben stumm.
  const muted = new Set(all.tasks.filter((t) => !t.autoRemoved).map((t) => t.id))
  for (const m of mods) {
    const record = { table: 'modifications' as const, id: m.id }
    if (registrationOpen(m) && !muted.has(`mod-${m.id}-eintragung`)) {
      out.push({ id: id(`mod:${m.id}:eintragung`), kind: 'registration', title: `Eintragung: ${m.title}`, stage: 'open', leadDays: days('registration'), signature: m.installDate ?? '', link: '/umbauten', record })
    }
    const covered = m.status === 'Verkauft' || m.status === 'Retourniert'
    if (m.warrantyEnd && m.warrantyEnd >= today && !covered && !muted.has(`mod-${m.id}-garantie`)) {
      out.push({ id: id(`mod:${m.id}:garantie`), kind: 'warranty', title: `Garantie läuft ab: ${m.title}`, date: m.warrantyEnd, stage: dateStage(m.warrantyEnd, today, days('warranty')), leadDays: days('warranty'), link: '/umbauten', record })
    }
  }

  // Zahlungspläne: nur die nächste Rate. Ob gezahlt wurde, prüft die App nicht.
  for (const e of own(all.expenses)) {
    if (!e.interval) continue
    const next = schedule(e, addDays(today, -1)).next
    if (!next) continue
    const kind = e.category === 'Kfz-Steuer' ? 'tax' : 'insurance'
    const leadDays = rule(kind).days ?? shortDays(settings.soonDays, INTERVAL_MONTHS[e.interval])
    out.push({ id: id(`expenses:${e.id}`), kind, title: `${e.category}: Rate fällig`, date: next, stage: dateStage(next, today, leadDays), leadDays, link: '/kosten', record: { table: 'expenses', id: e.id } })
  }

  // Reifenwechsel und Profiltiefe.
  const sets = own(all.wheelSets).filter((s) => !s.soldDate)
  const mounted = sets.find((s) => s.mounted)
  const season = mounted?.season
  if ((season === 'Sommer' || season === 'Winter') && sets.some((s) => s.season === 'Sommer') && sets.some((s) => s.season === 'Winter')) {
    const { target, date } = tireDeadline(season, today, settings.reminders?.summerFrom, settings.reminders?.winterFrom)
    const leadDays = days('tireChange')
    out.push({ id: id('reifenwechsel'), kind: 'tireChange', title: `Auf ${target === 'Winter' ? 'Winterräder' : 'Sommerräder'} wechseln`, date, stage: dateStage(date, today, leadDays), leadDays, link: '/reifen' })
  }
  const intervals = wheelIntervals(own(all.tireChanges), own(all.wheelSets), vehicle.currentKm)
  const measurements = own(all.measurements)
  for (const set of sets) {
    const limit = treadLimit(set, settings)
    const w = wear(set, measurements, setMileage(set, intervals), limit)
    if (!w.latest) continue
    const reached = w.latest.min <= limit
    const near = set === mounted && w.remainingKm !== undefined && w.remainingKm <= (rule('tread').km ?? settings.soonKm)
    if (!reached && !near) continue
    const mm = `${w.latest.min.toLocaleString('de-DE', { maximumFractionDigits: 1 })} mm`
    out.push({
      id: id(`profil:${set.id}`), kind: 'tread', title: reached ? `Profil ${set.name}: ${mm}` : `Profil ${set.name}: Grenze bald erreicht`,
      stage: w.latest.min <= LEGAL_TREAD ? 'overdue' : 'soon', kmLeft: reached ? undefined : w.remainingKm,
      leadDays: days('tread'), signature: `${w.latest.date ?? ''}|${w.latest.min}`, link: '/reifen',
    })
  }

  // Dokumente. Steht dieselbe Frist schon als Aufgabe oder Garantie da, zählt nur diese.
  const known = [...out]
  const sameAs: Partial<Record<string, ReminderKind>> = { 'HU-/AU-Bericht': 'hu', Versicherung: 'insurance', 'Kfz-Steuer': 'tax', Garantie: 'warranty' }
  for (const doc of own(all.attachments)) {
    const until = doc.validUntil
    if (!until || doc.kind === 'vehicle') continue
    const kind = sameAs[doc.category ?? '']
    const twin = known.some((r) => r.date && (
      // Die HU gilt bis zum Monatsende, auf dem Bericht steht oft nur ein Tag des Monats.
      r.kind === 'hu' && kind === 'hu' ? r.date.slice(0, 7) === until.slice(0, 7)
        : r.date === until && (r.kind === kind || doc.links?.some((l) => l.table === r.record?.table && l.id === r.record.id))
    ))
    if (twin) continue
    const category = doc.category ?? 'Dokument'
    out.push({
      id: id(`attachments:${doc.id}`), kind: 'document', title: `${doc.title || category} läuft ab`,
      // Dokumenttitel können Vertragsnummern enthalten.
      publicTitle: `${category === 'Sonstiges' ? 'Dokument' : category} läuft ab`,
      date: until, stage: dateStage(until, today, days('document')), leadDays: days('document'), link: '/dokumente',
    })
  }
  return out
}

const norm = (v: string) => v.replace(/[\s-]/g, '').toLocaleLowerCase('de-DE')

/** Entfernt Kennzeichen, FIN und Rechnungsnummern aus freien Texten, auch bei anderer Schreibweise. */
export function redact(text: string, secrets: string[]) {
  let out = text
  for (const secret of secrets) {
    const chars = [...norm(secret)].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    if (chars.length >= 4) out = out.replace(new RegExp(chars.join('[\\s-]*'), 'giu'), '…')
  }
  return out
}

const ORDER: Stage[] = ['overdue', 'soon', 'open', 'later']

export function reminders(all: ReminderSources, settings: ReminderConfig, today: string): Reminder[] {
  const secrets = [...all.vehicle.flatMap((v) => [v.plate, v.vin]), ...all.attachments.map((a) => a.invoiceNumber)].filter((v): v is string => Boolean(v))
  return all.vehicle
    .filter((v) => !v.deletedAt && isActive(v))
    .flatMap((vehicle) => {
      const label = vehicleLabel(vehicle)
      return forVehicle(vehicle, all, settings, today)
        .filter((r) => !settings.reminders?.kinds?.[r.kind]?.off)
        .map(({ record: _record, ...r }): Reminder => ({
          ...r,
          vehicleId: vehicle.id,
          vehicle: label,
          publicVehicle: redact(label, secrets),
          publicTitle: redact(r.publicTitle ?? r.title, secrets),
          daysLeft: r.date === undefined ? undefined : daysBetween(today, r.date),
          signature: r.signature ?? `${r.date ?? ''}|${r.km ?? ''}`,
        }))
    })
    .sort((a, b) => ORDER.indexOf(a.stage) - ORDER.indexOf(b.stage) || (a.date ?? '9999').localeCompare(b.date ?? '9999') || (a.kmLeft ?? Infinity) - (b.kmLeft ?? Infinity) || a.title.localeCompare(b.title, 'de'))
}

export function reminderText(r: Reminder) {
  const parts: string[] = []
  if (r.daysLeft === 0) parts.push('heute fällig')
  else if (r.daysLeft === 1) parts.push(`morgen fällig (${fmtDate(r.date)})`)
  else if (r.daysLeft !== undefined && r.daysLeft > 1) parts.push(`in ${r.daysLeft} Tagen (${fmtDate(r.date)})`)
  else if (r.date) parts.push(`seit ${fmtDate(r.date)}`)
  if (r.kmLeft !== undefined) parts.push(r.kmLeft > 0 ? `in ${fmtKm(r.kmLeft)}` : r.kmLeft === 0 ? 'jetzt fällig' : `${fmtKm(-r.kmLeft)} darüber`)
  else if (r.km !== undefined) parts.push(`bei ${fmtKm(r.km)}`)
  return parts.join(' · ') || (r.stage === 'open' ? 'offen, ohne Datum' : 'jetzt prüfen')
}

// --- Gerätebezogen: Ausblenden, Ruhezeit, schon gezeigt ---

export interface Quiet { from: string; to: string }
export type Shown = Record<string, { signature: string; stages: Stage[] }>

/** In Ortszeit, auch über Mitternacht. Gleiche oder fehlende Zeiten bedeuten: keine Ruhezeit. */
export function inQuietHours(now: Date, { from, to }: Quiet) {
  if (!from || !to || from === to) return false
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return from < to ? time >= from && time < to : time >= from || time < to
}

export const isHidden = (r: Reminder, hidden: Record<string, string>) => hidden[r.id] === r.signature

/** Fällige Fristen, deren Stufe noch nicht gezeigt wurde. */
export const unshown = (list: Reminder[], shown: Shown, hidden: Record<string, string>) =>
  list.filter((r) => (r.stage === 'soon' || r.stage === 'overdue') && !isHidden(r, hidden) &&
    !(shown[r.id]?.signature === r.signature && shown[r.id].stages.includes(r.stage)))

export function markShown(shown: Shown, list: Reminder[]): Shown {
  const out = { ...shown }
  for (const r of list) {
    const old = out[r.id]?.signature === r.signature ? out[r.id].stages : []
    out[r.id] = { signature: r.signature, stages: [...new Set([...old, r.stage])] }
  }
  return out
}

/** Ein gemeinsamer Hinweis für alle. Neutral nennt er weder Fahrzeug noch Titel. */
export function notificationText(list: Reminder[], detailed: boolean) {
  const count = list.length === 1 ? '1 Frist steht an' : `${list.length} Fristen stehen an`
  if (!detailed) return { title: 'Service Garage', body: `${count}. Öffne die App für die Einzelheiten.` }
  const lines = list.slice(0, 4).map((r) => `${r.publicVehicle}: ${r.publicTitle} (${r.stage === 'overdue' ? 'überfällig' : 'bald fällig'})`)
  if (list.length > 4) lines.push(`und ${list.length - 4} weitere`)
  return { title: `Service Garage: ${count}`, body: lines.join('\n') }
}
