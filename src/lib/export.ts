import type { Field } from '../features/fields'
import { documentFields, fixedFields, brakeFields, careFields, expenseFields, maintenanceFields, measurementFields, soldFields, soldVehicleFields, taskFields, tireChangeFields, vehicleFields, wheelSetFields, linkOptions, modificationFields, scenarioFields, valuationFields } from '../features/fields'
import type { Data } from '../hooks/useData'
import { createBackup, missingFiles } from './backup'
import { modCosts } from './calc/modifications'
import { describeDoc, docType, linkTargets } from './calc/documents'
import { setMileage, wheelIntervals, wheelStatus } from './calc/tires'
import { patchSettings } from './repo'
import { today } from './format'
import { fileSlug, vehicleLabel } from './calc/vehicles'
import { VEHICLE_STATUS } from '../types'

export interface Sheet {
  name: string
  columns: Field[]
  rows: object[]
}

/** Tabellen des angezeigten Fahrzeugs. `sensitive` nimmt Kennzeichen und FIN mit. */
export function sheets(d: Data, { sensitive = false, valuation = true } = {}): Sheet[] {
  const s = <T extends object>(name: string, columns: Field<T>[], rows: T[]) => ({ name, columns: columns as unknown as Field[], rows })
  const intervals = wheelIntervals(d.tireChanges, d.wheelSets, d.vehicle.currentKm)
  const wheels = d.wheelSets.map((w) => {
    const m = setMileage(w, intervals)
    return { ...w, status: wheelStatus(w), mileage: m.km, mileageNote: m.complete ? 'vollständig' : 'Kilometerstände fehlen' }
  })
  const targets = linkTargets(d)
  const documents = (d.attachments ?? []).filter((a) => a.kind !== 'vehicle').map((a) => {
    const v = describeDoc(a, targets)
    return { ...a, title: v.title, category: v.category, docDate: v.date, uploaded: a.createdAt.slice(0, 10), fileType: docType(a.mime), linkedTo: v.links.map((l) => l.label).join(', ') }
  })
  const mods = d.modifications.map((m) => ({ ...m, total: modCosts(m, d).total }))
  const all = [
    s('Fahrzeugdaten', [
      ...vehicleFields.filter((f) => (sensitive || !f.sensitive) && (valuation || f.key !== 'listPrice')),
      ...(valuation ? scenarioFields : []),
      ...(d.vehicle.status ? [{ key: 'status' as const, label: 'Status', options: VEHICLE_STATUS }, ...soldVehicleFields] : []),
    ], [d.vehicle]),
    s('Wartung', maintenanceFields, d.maintenance),
    s('Aufgaben', taskFields, d.tasks),
    s<(typeof wheels)[number]>('Radsätze', [...wheelSetFields, ...soldFields, { key: 'status', label: 'Status' }, { key: 'mileage', label: 'Laufleistung (km)', type: 'number' }, { key: 'mileageNote', label: 'Datenlage Laufleistung' }], wheels),
    s('Reifenwechsel', tireChangeFields(d.wheelSets), d.tireChanges),
    s('Reifenmessungen', measurementFields(d.wheelSets), d.measurements),
    s('Bremsen', brakeFields, d.brakes),
    s('Fahrzeugpflege', careFields, d.care),
    s('Fixkosten', fixedFields, d.expenses.filter(e => e.interval)),
    s('Ausgaben', expenseFields, d.expenses.filter(e => !e.interval)),
    s<(typeof mods)[number]>('Umbauten', [...modificationFields(linkOptions(d.maintenance, d.expenses)), { key: 'total', label: 'Gesamtkosten (€)', type: 'number' }], mods),
    s<(typeof documents)[number]>('Dokumente', [
      ...(documentFields as unknown as Field<(typeof documents)[number]>[]),
      { key: 'name', label: 'Dateiname' }, { key: 'fileType', label: 'Typ' }, { key: 'size', label: 'Größe (Byte)', type: 'number' },
      { key: 'uploaded', label: 'Hochgeladen am', type: 'date' }, { key: 'linkedTo', label: 'Verknüpft mit' },
    ], documents),
    s('Bewertungen', valuationFields, [...(d.valuations ?? [])].sort((a, b) => a.date.localeCompare(b.date))),
  ]
  // Die Druckansicht kann an Kaufinteressenten gehen: Bewertungen und Annahmen bleiben draußen.
  return valuation ? all : all.filter((x) => x.name !== 'Bewertungen')
}

export function cell(row: object, f: Field): string | number {
  const v = (row as Record<string, unknown>)[f.key]
  if (v === undefined) return ''
  if (Array.isArray(v)) return v.flatMap((id) => f.options?.flatMap((o) => (typeof o !== 'string' && o.value === id ? [o.label] : [])) ?? []).join(', ')
  if (f.type === 'checkbox') return v ? 'ja' : 'nein'
  const option = f.options?.find((o) => typeof o !== 'string' && o.value === v)
  if (option && typeof option !== 'string') return option.label
  return v as string | number
}

export function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  // Auf dem iPhone braucht der Download etwas Zeit.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export async function downloadBackup() {
  await patchSettings({ lastBackup: today() })
  const backup = await createBackup()
  download(`service-garage-backup-${today()}.json`, JSON.stringify(backup, null, 2), 'application/json')
  const missing = missingFiles(backup)
  if (missing.length) window.alert(`Das Backup wurde gespeichert, aber bei diesen Dateien fehlt der Inhalt:\n\n${missing.join('\n')}`)
}

function csvValue(v: string | number) {
  let s = typeof v === 'number' ? String(v).replace('.', ',') : v
  // Schutz vor Formeln, wenn die Datei in Excel geöffnet wird.
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return `"${s.replaceAll('"', '""')}"`
}

export function toCsv(sheet: Sheet) {
  const lines = [sheet.columns.map((c) => csvValue(c.label)), ...sheet.rows.map((r) => sheet.columns.map((c) => csvValue(cell(r, c))))]
  return '\uFEFF' + lines.map((l) => l.join(';')).join('\r\n')
}

/** Teil des Dateinamens, sobald es mehrere Fahrzeuge gibt. */
export const fileSuffix = (d: Pick<Data, 'vehicle' | 'vehicles'>) => ((d.vehicles?.length ?? 0) > 1 ? `-${fileSlug(vehicleLabel(d.vehicle))}` : '')

export const downloadCsv = (sheet: Sheet, suffix = '') => download(`${sheet.name}${suffix}-${today()}.csv`, toCsv(sheet), 'text/csv;charset=utf-8')

export async function buildWorkbook(data: Sheet[]) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  for (const sheet of data) {
    const ws = wb.addWorksheet(sheet.name, { views: [{ state: 'frozen', ySplit: 1 }] })
    ws.columns = sheet.columns.map((c) => ({ header: c.label, key: c.key, width: Math.min(45, Math.max(14, c.label.length + 2)) }))
    for (const row of sheet.rows) {
      ws.addRow(
        sheet.columns.map((c) => {
          const v = cell(row, c)
          if (c.type === 'date' && v) return new Date(`${v}T00:00:00Z`)
          return v === '' ? null : v
        }),
      )
    }
    sheet.columns.forEach((c, i) => {
      if (c.type === 'date') ws.getColumn(i + 1).numFmt = 'dd.mm.yyyy'
    })
    ws.getRow(1).font = { bold: true }
  }
  return wb.xlsx.writeBuffer()
}

export const downloadXlsx = async (data: Sheet[], suffix = '') =>
  download(`service-garage${suffix}-${today()}.xlsx`, await buildWorkbook(data), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
