export interface Base {
  id: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

/** Datensätze, die zu genau einem Fahrzeug gehören. Ohne Angabe gilt das erste Fahrzeug. */
export interface Owned extends Base {
  vehicleId?: string
}

export const VEHICLE_STATUS = ['Aktiv', 'Archiviert', 'Verkauft'] as const
export type VehicleStatus = (typeof VEHICLE_STATUS)[number]

export const MAINTENANCE_CATEGORIES = ['Ölwechsel', 'Inspektion', 'Reparatur', 'Reifen', 'Bremsen', 'Zubehör', 'Sonstiges'] as const
export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number]

export const FIXED_CATEGORIES = ['Versicherung', 'Kfz-Steuer'] as const
export const INTERVALS = ['monatlich', 'vierteljährlich', 'halbjährlich', 'jährlich'] as const
export const COST_CATEGORIES = [...FIXED_CATEGORIES, 'Kraftstoff', 'Ölwechsel', 'Inspektionen', 'Reifen', 'Bremsen', 'Reparaturen', 'Fahrzeugpflege', 'Zubehör', 'Umbauten', 'Sonstiges'] as const
export type CostCategory = (typeof COST_CATEGORIES)[number]

export interface Vehicle extends Base {
  /** Eigene Bezeichnung; ohne Angabe gelten Hersteller und Modell. */
  name?: string
  /** Sensibel: nur in den Fahrzeugdaten und auf ausdrücklichen Wunsch im Export. */
  plate?: string
  vin?: string
  purchaseDate?: string
  /** Kauf- und Verkaufspreis zählen nicht zu den laufenden Kosten. */
  purchasePrice?: number
  status?: VehicleStatus
  soldDate?: string
  soldPrice?: number
  soldKm?: number
  make?: string
  model?: string
  generation?: string
  modelYear?: number
  firstRegistration?: string
  handoverDate?: string
  handoverKm?: number
  engine?: string
  powerPs?: number
  transmission?: string
  drivetrain?: string
  fuel?: string
  color?: string
  interior?: string
  equipment?: string
  currentKm?: number
  kmDate?: string
  /** Verlauf der eingetragenen Stände. */
  kmLog?: { date: string; km: number }[]
  annualKm?: number
  consumption?: number
  drivingProfile?: string
  /** Neupreis laut Liste, nur zum Vergleich mit dem Wert. */
  listPrice?: number
  /** Eigene Annahmen je Szenario: jährliche Wertänderung in %. Flach, damit der Abgleich feldweise zusammenführt. */
  valueBest?: number
  valueReal?: number
  valueWorst?: number
  /** Zeitraum der Szenarien in Jahren (1–10). */
  valueYears?: number
}

export interface MaintenanceEntry extends Owned {
  title: string
  category: MaintenanceCategory
  date?: string
  km?: number
  kmApprox?: boolean
  cost?: number
  workshop?: string
  parts?: string
  notes?: string
  oilBrand?: string
  oilSpec?: string
  oilApproval?: string
  oilAmount?: number
  oilFilter?: string
}

export const LINK_TABLES = ['vehicle', 'maintenance', 'expenses', 'wheelSets', 'tireChanges', 'brakes', 'care', 'modifications', 'tasks'] as const
export type LinkTable = (typeof LINK_TABLES)[number]
export interface FileLink {
  table: LinkTable
  id: string
}

export const DOC_CATEGORIES = ['Kaufvertrag', 'Fahrzeugunterlagen', 'Zulassungsbescheinigung', 'Versicherung', 'Kfz-Steuer', 'Wartungsrechnung', 'Reparaturrechnung', 'Ölwechsel', 'Inspektion', 'HU-/AU-Bericht', 'Gutachten', 'ABE', 'TÜV-Eintragung', 'Reifen und Felgen', 'Garantie', 'Zubehör', 'Umbauten', 'Bedienungsanleitung', 'Sonstiges'] as const
export type DocCategory = (typeof DOC_CATEGORIES)[number]

/** Freiwillige Angaben zu einem Dokument. Betrag und km sind rein informativ. */
export interface DocMeta {
  title?: string
  category?: DocCategory
  issuer?: string
  docDate?: string
  validUntil?: string
  invoiceNumber?: string
  amount?: number
  km?: number
  tags?: string
  notes?: string
}

/** Metadaten einer Datei. Der Inhalt liegt in der Tabelle `files` unter derselben ID. */
export interface Attachment extends Owned, DocMeta {
  links: FileLink[]
  /** Aus `links` abgeleitet, nur für den Index. */
  linkIds: string[]
  name: string
  mime: string
  size: number
  /** Foto für die Galerie oder Fahrzeugbild; ohne Angabe ist der Anhang ein Dokument. */
  kind?: 'photo' | 'vehicle'
  stage?: PhotoStage
}

export interface StoredFile {
  id: string
  dataUrl: string
}

export type Priority = 'hoch' | 'mittel' | 'niedrig'

export interface RecurringTask extends Owned {
  /** Kennung der Standardaufgaben (z. B. `hu`, `dsg`), unabhängig von der ID. */
  key?: string
  once?: boolean
  targetDate?: string
  targetKm?: number
  title: string
  category: string
  kmMin?: number
  kmMax?: number
  months?: number
  monthsMax?: number
  lastDate?: string
  lastKm?: number
  priority: Priority
  notes?: string
  /** Letzte Durchführung wird aus den Ölwechseln der Wartungshistorie übernommen. */
  linkOil?: boolean
  /** Herkunft einer automatisch angelegten Aufgabe (ID des Umbaus). */
  sourceId?: string
  /** Zuletzt automatisch gesetzter Stand. Weicht die Aufgabe ab, gilt sie als bearbeitet. */
  autoTitle?: string
  autoDate?: string
  /** Vom System entfernt, weil der Anlass entfallen ist; darf wieder erscheinen. */
  autoRemoved?: boolean
}

export interface WheelSet extends Owned {
  name: string
  mounted?: boolean
  season?: string
  rim?: string
  rimSize?: string
  offset?: string
  boltPattern?: string
  color?: string
  rimMaker?: string
  tireMaker?: string
  tireModel?: string
  tireSize?: string
  pressureFront?: number
  pressureRear?: number
  dot?: string
  storage?: string
  condition?: string
  boughtDate?: string
  price?: number
  /** Kaufpreis und Verkaufserlös zählen zu den Gesamtkosten. */
  priceInCosts?: boolean
  /** Durchschnittliches Profil beim ersten erfassten Einsatz. */
  initialTread?: number
  /** Kilometer, die der Satz vor der Erfassung schon gelaufen ist. */
  initialKm?: number
  /** Gesetzt, sobald der Radsatz nicht mehr vorhanden ist. */
  soldDate?: string
  soldPrice?: number
  /** Kilometerstand beim Abbau, falls der Satz bis zum Abgang montiert war. */
  soldKm?: number
  disposed?: boolean
  notes?: string
}

export interface TireChange extends Owned {
  date: string
  km?: number
  /** Ohne Angabe: Montage. Sie beendet zugleich den Einsatz des vorherigen Satzes. */
  action?: 'Montage' | 'Demontage'
  wheelSetId: string
  cost?: number
  workshop?: string
  notes?: string
}

/** Einzelmessungen je Reifen: I innen, M Mitte, O außen. */
export type TreadZones = { [K in `${'fl' | 'fr' | 'rl' | 'rr'}${'I' | 'M' | 'O'}`]?: number }

export interface TireMeasurement extends Owned, TreadZones {
  detailed?: boolean
  date: string
  km?: number
  wheelSetId: string
  fl?: number
  fr?: number
  rl?: number
  rr?: number
  pressureFront?: number
  pressureRear?: number
  notes?: string
}

export interface BrakeRecord extends Owned {
  date: string
  km?: number
  axle: 'vorne' | 'hinten'
  part: 'Beläge' | 'Scheiben'
  action: 'Kontrolle' | 'Wechsel'
  condition?: string
  thickness?: number
  cost?: number
  notes?: string
}

export interface CareEntry extends Owned {
  type: string
  date: string
  km?: number
  products?: string
  cost?: number
  notes?: string
}

export interface Expense extends Owned {
  category: CostCategory
  date: string
  amount: number
  km?: number
  interval?: typeof INTERVALS[number]
  endDate?: string
  liters?: number
  fill?: 'Voll' | 'Teil'
  station?: string
  fuelType?: string
  notes?: string
}

/** Eigene Bewertung zu einem Stichtag. Mindestens einer der drei Beträge ist angegeben. */
export interface Valuation extends Owned {
  date: string
  km?: number
  /** Geschätzter Marktwert. Nur er fließt in die Wertkurve ein. */
  market?: number
  dealer?: number
  private?: number
  source?: string
  notes?: string
}

export const PHOTO_STAGES = ['Vorher', 'Nachher'] as const
export type PhotoStage = (typeof PHOTO_STAGES)[number]

export const MOD_CATEGORIES = ['Optik', 'Innenraum', 'Exterieur', 'Felgen', 'Fahrwerk', 'Motor', 'Leistungssteigerung', 'Abgasanlage', 'Bremsen', 'Elektronik', 'Codierungen', 'Beleuchtung', 'Fahrzeugschutz', 'Komfort', 'Zubehör', 'Sonstiges'] as const
export type ModCategory = (typeof MOD_CATEGORIES)[number]
export const MOD_STATUS = ['Geplant', 'Bestellt', 'Gekauft', 'Verbaut', 'Ausgebaut', 'Verkauft', 'Retourniert'] as const
export type ModStatus = (typeof MOD_STATUS)[number]
export const ANSWERS = ['Ja', 'Nein', 'Unbekannt'] as const
export type Answer = (typeof ANSWERS)[number]

/** Angaben zur Zulassung. Ohne Angabe gilt „Unbekannt“; die App bewertet nichts. */
export const APPROVALS = [
  ['regRequired', 'Eintragung erforderlich'],
  ['registered', 'Eintragung erfolgt'],
  ['abe', 'ABE'],
  ['ece', 'ECE-Genehmigung'],
  ['partsReport', 'Teilegutachten'],
  ['singleApproval', 'Einzelabnahme erforderlich'],
  ['testReport', 'Prüfbericht'],
  ['originalParts', 'Originalteile vorhanden'],
  ['reversible', 'Rückrüstung möglich'],
] as const
export type ApprovalKey = (typeof APPROVALS)[number][0]

export interface Modification extends Owned, Partial<Record<ApprovalKey, Answer>> {
  title: string
  category: ModCategory
  status: ModStatus
  maker?: string
  model?: string
  partNumber?: string
  plannedDate?: string
  purchaseDate?: string
  installDate?: string
  km?: number
  price?: number
  installCost?: number
  otherCost?: number
  vendor?: string
  link?: string
  place?: string
  workshop?: string
  warrantyEnd?: string
  checkDate?: string
  registeredDate?: string
  soldDate?: string
  soldPrice?: number
  refundDate?: string
  refund?: number
  /** Vorhandene Ausgaben oder Wartungen, deren Kosten statt der eigenen zählen. */
  linkedIds: string[]
  noAutoTasks?: boolean
  notes?: string
}

export const REMINDER_KINDS = ['oil', 'inspection', 'maintenance', 'hu', 'tireChange', 'tread', 'insurance', 'tax', 'warranty', 'document', 'registration', 'own'] as const
export type ReminderKind = (typeof REMINDER_KINDS)[number]
/** Ohne Angabe gelten „an“ sowie `soonDays` und `soonKm`. */
export interface ReminderRule {
  off?: boolean
  days?: number
  km?: number
}
export interface ReminderSettings {
  kinds?: Partial<Record<ReminderKind, ReminderRule>>
  /** Eigene Stichtage für den Reifenwechsel als `MM-TT`. */
  summerFrom?: string
  winterFrom?: string
}

export interface Settings extends Base {
  reminders?: ReminderSettings
  accent: string
  soonKm: number
  soonDays: number
  setupDone: boolean
  lastBackup?: string
  /** Eigene Reihenfolge der Kacheln im Dashboard. */
  statOrder?: string[]
  panelOrder?: string[]
  hiddenTiles?: string[]
  /** Persönliche Warnschwellen für die Profiltiefe in mm. */
  treadSummer?: number
  treadWinter?: number
  /** Zuletzt gewähltes Fahrzeug und das Fahrzeug, mit dem die App startet. */
  activeVehicleId?: string
  defaultVehicleId?: string
}
