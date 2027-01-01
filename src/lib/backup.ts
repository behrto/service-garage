import { z } from 'zod'
import { db, TABLE_NAMES, type TableName } from './db'
import { defaultSettings, defaultVehicle } from '../data/defaults'
import { INTERVALS, FIXED_CATEGORIES, COST_CATEGORIES, MAINTENANCE_CATEGORIES, ANSWERS, APPROVALS, MOD_CATEGORIES, MOD_STATUS, PHOTO_STAGES } from '../types'
import { safeLink } from './calc/modifications'

const base = { id: z.string().min(1), createdAt: z.string(), updatedAt: z.string(), deletedAt: z.string().optional() }
const rec = <T extends z.ZodRawShape>(shape: T) => z.array(z.looseObject({ ...base, ...shape })).default([])
const str = z.string()
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum muss das Format JJJJ-MM-TT haben')
const n = z.number()
const opt = <T extends z.ZodType>(t: T) => t.optional()

const schema = z.object({
  app: z.literal('service-garage'),
  version: z.literal(1),
  exportedAt: str,
  data: z.object({
    vehicle: rec({ currentKm: opt(n), handoverKm: opt(n), annualKm: opt(n), kmDate: opt(date) }),
    maintenance: rec({ title: str, category: z.enum(MAINTENANCE_CATEGORIES), date: opt(date), km: opt(n), cost: opt(n) }),
    attachments: rec({ entryId: str, name: str, mime: str, size: n, dataUrl: z.string().startsWith('data:'), kind: opt(z.literal('photo')), stage: opt(z.enum(PHOTO_STAGES)) }),
    tasks: rec({ title: str, category: str, once: opt(z.boolean()), targetDate: opt(date), targetKm: opt(n), priority: z.enum(['hoch', 'mittel', 'niedrig']), kmMin: opt(n), kmMax: opt(n), months: opt(n), monthsMax: opt(n), lastDate: opt(date), lastKm: opt(n), sourceId: opt(str), autoTitle: opt(str), autoDate: opt(date), autoRemoved: opt(z.boolean()) }),
    wheelSets: rec({ name: str, soldDate: opt(date), boughtDate: opt(date), price: opt(n), soldPrice: opt(n), initialKm: opt(n), initialTread: opt(n), soldKm: opt(n) }),
    tireChanges: rec({ date, km: opt(n), wheelSetId: str, cost: opt(n), action: opt(z.enum(['Montage', 'Demontage'])) }),
    measurements: rec({ date, wheelSetId: str, km: opt(n) }),
    brakes: rec({ date, axle: z.enum(['vorne', 'hinten']), part: z.enum(['Beläge', 'Scheiben']), action: z.enum(['Kontrolle', 'Wechsel']), cost: opt(n) }),
    care: rec({ type: str, date, cost: opt(n) }),
    expenses: rec({ category: z.enum(COST_CATEGORIES), date, amount: n, km: opt(n), liters: opt(n), fill: opt(z.enum(['Voll', 'Teil'])), station: opt(str), fuelType: opt(str),
      interval: opt(z.enum(INTERVALS)), endDate: opt(z.iso.date()),
    }).refine(rows => rows.every(e => !e.interval || (
      FIXED_CATEGORIES.some(c => c === e.category) && e.amount > 0 && z.iso.date().safeParse(e.date).success &&
      (!e.endDate || e.endDate >= e.date)
    )), 'Ungültiger Fixkostenplan'),
    modifications: rec({
      title: str, category: z.enum(MOD_CATEGORIES), status: z.enum(MOD_STATUS), linkedIds: z.array(str).default([]), noAutoTasks: opt(z.boolean()),
      link: opt(str.transform(safeLink)), km: opt(n), price: opt(n), installCost: opt(n), otherCost: opt(n), soldPrice: opt(n), refund: opt(n),
      plannedDate: opt(date), purchaseDate: opt(date), installDate: opt(date), warrantyEnd: opt(date), checkDate: opt(date), registeredDate: opt(date), soldDate: opt(date), refundDate: opt(date),
      ...Object.fromEntries(APPROVALS.map(([key]) => [key, opt(z.enum(ANSWERS))])),
    }),
    settings: rec({ accent: z.string().regex(/^#[0-9a-fA-F]{6}$/), soonKm: n, soonDays: n, setupDone: z.boolean(), lastBackup: opt(str), hiddenTiles: opt(z.array(str)), treadSummer: opt(n), treadWinter: opt(n) }),
  }),
})
export type Backup = z.infer<typeof schema>

export function parseBackup(text: string): Backup {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error('Die Datei ist kein gültiges JSON.')
  }
  const r = schema.safeParse(json)
  if (!r.success) {
    const issue = r.error.issues[0]
    if (issue.path[0] === 'app') throw new Error('Das ist keine Backup-Datei von Service Garage.')
    if (issue.path[0] === 'version') throw new Error('Diese Backup-Version wird nicht unterstützt.')
    throw new Error(`Die Backup-Datei ist fehlerhaft bei „${issue.path.join('.')}“: ${issue.message}`)
  }
  return r.data
}

export async function createBackup() {
  const data = await db.transaction('r', TABLE_NAMES.map(t => db.table(t)), async () =>
    Object.fromEntries(await Promise.all(TABLE_NAMES.map(async t => [t, await db.table(t).toArray()]))))
  return { app: 'service-garage', version: 1, exportedAt: new Date().toISOString(), data } as unknown as Backup
}

/** Ersetzt alle lokalen Daten. Schlägt etwas fehl, bleibt der alte Stand erhalten. */
export async function restoreBackup(backup: Backup) {
  const data = backup.data as unknown as Record<TableName, object[]>
  await db.transaction('rw', TABLE_NAMES.map((t) => db.table(t)), async () => {
    for (const t of TABLE_NAMES) {
      await db.table(t).clear()
      await db.table(t).bulkAdd(data[t])
    }
    if (!data.vehicle.length) await db.vehicle.add(defaultVehicle())
    await db.settings.put({ ...defaultSettings(), ...(await db.settings.get('settings')), setupDone: true })
  })
}

export async function importFile(file: File, beforeRestore?: () => void): Promise<boolean> {
  const backup = parseBackup(await file.text())
  const when = new Date(backup.exportedAt).toLocaleDateString('de-DE')
  if (!window.confirm(`Backup vom ${when} einspielen?\n\nAlle aktuell in diesem Browser gespeicherten Daten werden ersetzt.`)) return false
  beforeRestore?.()
  await restoreBackup(backup)
  return true
}
