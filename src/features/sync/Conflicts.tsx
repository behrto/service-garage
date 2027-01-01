import { useState } from 'react'
import { brakeFields, careFields, documentFields, expenseFields, fixedFields, maintenanceFields, measurementFields, modificationFields, soldFields, scenarioFields, soldVehicleFields, taskFields, tireChangeFields, valuationFields, vehicleFields, wheelSetFields, type Field } from '../fields'
import { vehicleLabel } from '../../lib/calc/vehicles'
import { fmtDate } from '../../lib/format'
import { canKeepBoth, content, idOf, keyOf, resolveConflict, type ConflictView, type Overview, type Rec } from '../../lib/sync/service'
import { KIND_LABEL } from '../../lib/calc/reminders'
import type { ReminderKind, ReminderRule, ReminderSettings, Vehicle } from '../../types'

const TABLE_LABEL: Record<string, string> = {
  vehicle: 'Fahrzeug', maintenance: 'Wartung', attachments: 'Dokument', tasks: 'Aufgabe', wheelSets: 'Radsatz', tireChanges: 'Reifenwechsel',
  measurements: 'Reifenmessung', brakes: 'Bremsen', care: 'Fahrzeugpflege', expenses: 'Ausgabe', modifications: 'Umbau', valuations: 'Bewertung', settings: 'Einstellungen',
}

const FIELDS: Record<string, Field<never>[]> = {
  vehicle: [...vehicleFields, ...soldVehicleFields, ...scenarioFields], valuations: valuationFields, maintenance: maintenanceFields, tasks: taskFields, wheelSets: [...wheelSetFields, ...soldFields],
  tireChanges: tireChangeFields([]), measurements: measurementFields([]), brakes: brakeFields, care: careFields, expenses: [...fixedFields, ...expenseFields],
  modifications: modificationFields([]), attachments: documentFields,
} as unknown as Record<string, Field<never>[]>

const EXTRA: Record<string, string> = {
  deletedAt: 'Gelöscht', status: 'Status', mounted: 'Montiert', kmLog: 'Kilometerverlauf', name: 'Bezeichnung', stage: 'Foto', links: 'Verknüpft mit',
  vehicleId: 'Fahrzeug', accent: 'Akzentfarbe', soonKm: 'Vorwarnung in Kilometern', soonDays: 'Vorwarnung in Tagen', treadSummer: 'Warnschwelle Sommerreifen (mm)',
  treadWinter: 'Warnschwelle Winter- und Ganzjahresreifen (mm)', hiddenTiles: 'Ausgeblendete Kacheln', statOrder: 'Reihenfolge der Kennzahlen', panelOrder: 'Reihenfolge der Kacheln',
  defaultVehicleId: 'Standardfahrzeug', reminders: 'Erinnerungen', linkOil: 'Ölwechsel aus der Historie', size: 'Größe (Byte)', autoRemoved: 'Automatisch entfernt',
}
const HIDDEN = ['id', 'createdAt', 'updatedAt', 'linkIds', 'key', 'sourceId', 'autoTitle', 'autoDate', 'mime', 'kind']

type Records = Overview['records']

/** Lesbarer Name eines Datensatzes für Verweise. */
function nameOf(table: string, id: string, records: Records) {
  const r = records.get(keyOf(table, id)) as Record<string, unknown> | undefined
  if (!r) return 'nicht mehr vorhanden'
  if (table === 'vehicle') return vehicleLabel(r as unknown as Vehicle)
  return String(r.title ?? r.name ?? r.type ?? r.category ?? r.date ?? TABLE_LABEL[table])
}

function describeReminders({ kinds = {}, summerFrom, winterFrom }: ReminderSettings) {
  const day = (value: string) => value.split('-').reverse().join('.') + '.'
  const rules = (Object.entries(kinds) as [ReminderKind, ReminderRule][]).map(([kind, r]) =>
    `${KIND_LABEL[kind] ?? kind}: ${[r.off && 'aus', r.days !== undefined && `${r.days} Tage`, r.km !== undefined && `${r.km} km`].filter(Boolean).join(', ') || 'Standard'}`)
  return [...rules, summerFrom && `Sommerräder ab ${day(summerFrom)}`, winterFrom && `Winterräder ab ${day(winterFrom)}`].filter(Boolean).join(' · ') || 'Standard'
}

function show(key: string, data: Rec | null, records: Records): string {
  const v = data?.[key]
  if (v === undefined || v === '') return '–'
  if (key === 'deletedAt') return 'ja'
  if (typeof v === 'boolean') return v ? 'ja' : 'nein'
  if (key === 'reminders') return describeReminders(v as ReminderSettings)
  if (key === 'wheelSetId') return nameOf('wheelSets', String(v), records)
  if (key === 'vehicleId' || key === 'defaultVehicleId') return nameOf('vehicle', String(v), records)
  if (key === 'links') return (v as { table: string; id: string }[]).map((l) => `${TABLE_LABEL[l.table]}: ${nameOf(l.table, l.id, records)}`).join(', ') || '–'
  if (key === 'linkedIds') return (v as string[]).map((id) => nameOf(records.has(keyOf('maintenance', id)) ? 'maintenance' : 'expenses', id, records)).join(', ') || '–'
  if (key === 'kmLog') return (v as { date: string; km: number }[]).slice(-3).map((e) => `${fmtDate(e.date)}: ${e.km} km`).join(', ')
  if (Array.isArray(v)) return v.join(', ') || '–'
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? fmtDate(String(v)) : String(v)
}

function title(c: ConflictView, records: Records) {
  if (c.table === 'settings') return 'Einstellungen'
  const data = (c.mine.data ?? c.others.find((o) => o.data)?.data) as Record<string, unknown> | undefined
  const name = c.table === 'vehicle' && data ? vehicleLabel(data as unknown as Vehicle)
    : c.table === 'expenses' && data ? `${data.category}, ${fmtDate(String(data.date))}`
    : c.table === 'valuations' && data ? fmtDate(String(data.date))
    : c.table === 'tireChanges' || c.table === 'measurements' ? `${nameOf('wheelSets', String(data?.wheelSetId), records)}, ${fmtDate(String(data?.date))}`
      : String(data?.title ?? data?.name ?? data?.type ?? data?.category ?? (data?.part ? `${data.part} ${data.axle}` : ''))
  return `${TABLE_LABEL[c.table] ?? c.table}: ${name || idOf(c.key)}`
}

const when = (at?: string) => (at && !at.startsWith('2000-') ? new Date(at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : 'Zeitpunkt unbekannt')

function Conflict({ c, names, records }: { c: ConflictView; names: Record<string, string>; records: Records }) {
  const [busy, setBusy] = useState(false)
  const act = async (choice: Parameters<typeof resolveConflict>[1], confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(true)
    try {
      await resolveConflict(c.key, choice)
    } catch (err) {
      window.alert((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const heading = title(c, records)

  if (c.revived) {
    return (
      <li className="rounded-xl border border-amber-400/50 p-3">
        <h4 className="break-words font-semibold">{heading}</h4>
        <p className="mt-1 text-sm text-muted">Dieses Fahrzeug wurde auf einem Gerät endgültig gelöscht, auf einem anderen gab es dazu aber noch neue oder geänderte Einträge. Es wurde deshalb samt Daten wiederhergestellt.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void act({ keep: 'mine' })}>Fahrzeug behalten</button>
          <button type="button" className="btn" disabled={busy} onClick={() => void act({ keep: 'delete-vehicle' }, `${heading} mit allen Einträgen und Dateien endgültig löschen? Das gilt nach dem Abgleich auf allen Geräten.`)}>Endgültig löschen</button>
        </div>
      </li>
    )
  }

  return (
    <li className="rounded-xl border border-amber-400/50 p-3">
      <h4 className="break-words font-semibold">{heading}</h4>
      {c.others.map((other, index) => {
        const labels = new Map((FIELDS[c.table] ?? []).map((f) => [f.key as string, f.label]))
        const keys = [...new Set([...Object.keys(c.mine.data ?? {}), ...Object.keys(other.data ?? {})])]
          .filter((k) => !HIDDEN.includes(k) && !(c.table === 'settings' && ['activeVehicleId', 'lastBackup', 'setupDone'].includes(k)))
          .filter((k) => content(c.table, { id: '', [k]: c.mine.data?.[k] }) !== content(c.table, { id: '', [k]: other.data?.[k] }))
        const from = names[other.by ?? ''] ?? 'Anderes Gerät'
        const side = (label: string, data: Rec | null, at: string | undefined, key: string) => (
          <div className="min-w-0">
            <span className="block text-xs text-muted">{label}</span>
            <span className="break-words">{data ? show(key, data, records) : at ? 'endgültig gelöscht' : '–'}</span>
          </div>
        )
        return (
          <div key={index} className="mt-2 text-sm">
            <div className="grid grid-cols-2 gap-3 font-medium">
              <div className="min-w-0 break-words">Dieses Gerät<span className="block text-xs font-normal text-muted">{when(c.mine.at)}</span></div>
              <div className="min-w-0 break-words">{from}<span className="block text-xs font-normal text-muted">{when(other.at)}</span></div>
            </div>
            {!c.mine.data && <p className="mt-2 rounded-lg bg-raised p-2">Auf diesem Gerät wurde der Datensatz endgültig gelöscht.</p>}
            {!other.data && <p className="mt-2 rounded-lg bg-raised p-2">Auf „{from}“ wurde der Datensatz endgültig gelöscht.</p>}
            <dl className="mt-2 space-y-2">
              {keys.map((k) => (
                <div key={k} className="border-t border-line pt-1">
                  <dt className="text-xs font-medium">{labels.get(k) ?? EXTRA[k] ?? k}</dt>
                  <dd className="grid grid-cols-2 gap-3">
                    {side('Eigene', c.mine.data, undefined, k)}
                    {side('Andere', other.data, undefined, k)}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn" disabled={busy} onClick={() => void act({ keep: 'mine' }, other.data && !other.data.deletedAt ? undefined : 'Eigene Fassung behalten und das Löschen auf dem anderen Gerät verwerfen?')}>Eigene behalten</button>
              <button type="button" className="btn" disabled={busy} onClick={() => void act({ keep: 'other', index }, other.data && !other.data.deletedAt ? undefined : 'Diesen Datensatz wirklich löschen?')}>Andere übernehmen</button>
              {canKeepBoth(c.key, c.mine.data, other.data) && <button type="button" className="btn" disabled={busy} onClick={() => void act({ keep: 'both', index, newId: crypto.randomUUID() })}>Beide behalten</button>}
            </div>
          </div>
        )
      })}
    </li>
  )
}

export function Conflicts({ overview }: { overview: Overview }) {
  const { conflicts, meta, records } = overview
  if (!conflicts.length) return null
  return (
    <div>
      <h3 className="font-semibold">Konflikte ({conflicts.length})</h3>
      <p className="mb-2 text-sm text-muted">Hier wurde auf mehreren Geräten Unterschiedliches geändert. Beide Fassungen sind gespeichert; bis zu deiner Entscheidung gilt die dieses Geräts.</p>
      <ul className="space-y-3">
        {conflicts.map((c) => <Conflict key={c.key} c={c} names={meta.names} records={records} />)}
      </ul>
    </div>
  )
}
