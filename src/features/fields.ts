/** Feldbeschreibungen: eine Quelle für Formulare, CSV und Excel. */
import { fmtDate, fmtEur } from '../lib/format'
import { WHEEL_LABEL, WHEELS, ZONES } from '../lib/calc/tires'
import { DOC_CATEGORIES, FIXED_CATEGORIES, INTERVALS, COST_CATEGORIES, MAINTENANCE_CATEGORIES, ANSWERS, APPROVALS, MOD_CATEGORIES, MOD_STATUS, type DocMeta, type Modification, type BrakeRecord, type CareEntry, type Expense, type MaintenanceEntry, type RecurringTask, type TireChange, type TireMeasurement, type Valuation, type Vehicle, type WheelSet } from '../types'

export interface Field<T = object> {
  key: keyof T & string
  label: string
  type?: 'text' | 'number' | 'date' | 'textarea' | 'select' | 'checkbox' | 'multiselect'
  /** Überschrift, unter der das Feld im Formular steht. */
  section?: string
  options?: readonly (string | { value: string; label: string })[]
  suggestions?: readonly string[]
  required?: boolean
  min?: number
  placeholder?: string
  /** Erscheint in Druckansicht und Tabellenexport nur auf ausdrücklichen Wunsch. */
  sensitive?: boolean
  show?: (values: Record<string, unknown>) => boolean
}

const isOil = (v: Record<string, unknown>) => v.category === 'Ölwechsel'

export const maintenanceFields: Field<MaintenanceEntry>[] = [
  { key: 'title', label: 'Maßnahme', required: true },
  { key: 'category', label: 'Kategorie', type: 'select', options: MAINTENANCE_CATEGORIES, required: true },
  { key: 'date', label: 'Datum', type: 'date' },
  { key: 'km', label: 'Kilometerstand', type: 'number' },
  { key: 'kmApprox', label: 'Kilometerstand ist ungefähr', type: 'checkbox' },
  { key: 'cost', label: 'Kosten (€)', type: 'number' },
  { key: 'workshop', label: 'Werkstatt' },
  { key: 'oilBrand', label: 'Ölmarke', show: isOil },
  { key: 'oilSpec', label: 'Ölspezifikation / Viskosität', show: isOil },
  { key: 'oilApproval', label: 'Herstellerfreigabe', show: isOil },
  { key: 'oilAmount', label: 'Ölmenge (Liter)', type: 'number', show: isOil },
  { key: 'oilFilter', label: 'Ölfilter', show: isOil },
  { key: 'parts', label: 'Ersatzteile und Materialien', type: 'textarea' },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]

export const taskFields: Field<RecurringTask>[] = [
  { key: 'title', label: 'Bezeichnung', required: true },
  { key: 'category', label: 'Kategorie', required: true },
  { key: 'priority', label: 'Priorität', type: 'select', options: ['hoch', 'mittel', 'niedrig'], required: true },
  { key: 'once', label: 'Einmalige Aufgabe', type: 'checkbox' },
  { key: 'targetDate', label: 'Fällig am', type: 'date', show: v => !!v.once },
  { key: 'targetKm', label: 'Fällig bei (km)', type: 'number', show: v => !!v.once },
  { key: 'kmMin', label: 'Intervall km (ab)', type: 'number', show: v => !v.once },
  { key: 'kmMax', label: 'Intervall km (spätestens)', type: 'number', show: v => !v.once },
  { key: 'months', label: 'Intervall Monate (ab)', type: 'number', show: v => !v.once },
  { key: 'monthsMax', label: 'Intervall Monate (spätestens)', type: 'number', show: v => !v.once },
  { key: 'lastDate', label: 'Letzte Durchführung', type: 'date', show: v => !v.once },
  { key: 'lastKm', label: 'Kilometerstand dabei', type: 'number', show: v => !v.once },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]

export const wheelSetFields: Field<WheelSet>[] = [
  { key: 'name', label: 'Bezeichnung', required: true },
  { key: 'season', label: 'Saison', type: 'select', options: ['Sommer', 'Winter', 'Ganzjahr'] },
  { key: 'rimMaker', label: 'Felgenhersteller' },
  { key: 'rim', label: 'Felgenmodell' },
  { key: 'rimSize', label: 'Felgengröße' },
  { key: 'offset', label: 'Einpresstiefe (ET)' },
  { key: 'boltPattern', label: 'Lochkreis' },
  { key: 'color', label: 'Farbe' },
  { key: 'tireMaker', label: 'Reifenhersteller' },
  { key: 'tireModel', label: 'Reifenmodell' },
  { key: 'tireSize', label: 'Reifengröße' },
  { key: 'pressureFront', label: 'Richtdruck vorne (bar)', type: 'number' },
  { key: 'pressureRear', label: 'Richtdruck hinten (bar)', type: 'number' },
  { key: 'dot', label: 'DOT (WWJJ)', placeholder: 'z. B. 1230' },
  { key: 'initialTread', label: 'Anfangsprofiltiefe (mm)', type: 'number' },
  { key: 'initialKm', label: 'Schon gefahren vor der Erfassung (km)', type: 'number' },
  { key: 'boughtDate', label: 'Kaufdatum', type: 'date' },
  { key: 'price', label: 'Kaufpreis (€)', type: 'number' },
  { key: 'priceInCosts', label: 'Kaufpreis und Verkaufserlös in die Gesamtkosten einrechnen (nur, wenn nicht schon als Ausgabe oder Wartung erfasst)', type: 'checkbox' },
  { key: 'condition', label: 'Zustand' },
  { key: 'storage', label: 'Einlagerung / Lagerort' },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]

export const soldFields: Field<WheelSet>[] = [
  { key: 'disposed', label: 'Entsorgt statt verkauft', type: 'checkbox' },
  { key: 'soldDate', label: 'Abgegeben am', type: 'date', required: true },
  { key: 'soldPrice', label: 'Verkaufspreis (€)', type: 'number', show: (v) => !v.disposed },
  { key: 'soldKm', label: 'Kilometerstand beim Abbau (falls noch montiert)', type: 'number' },
]

/** Verkaufte Radsätze stehen nicht mehr zur Wahl, außer der Eintrag verweist schon darauf. */
export const selectableSets = (sets: WheelSet[], currentId?: string) => sets.filter((s) => !s.soldDate || s.id === currentId)

export const tireChangeFields = (sets: WheelSet[]): Field<TireChange>[] => [
  { key: 'date', label: 'Datum', type: 'date', required: true },
  { key: 'action', label: 'Art (ohne Angabe: Montage)', type: 'select', options: ['Montage', 'Demontage'] },
  { key: 'km', label: 'Kilometerstand', type: 'number' },
  { key: 'wheelSetId', label: 'Radsatz', type: 'select', options: sets.map((s) => ({ value: s.id, label: s.name })), required: true },
  { key: 'cost', label: 'Kosten (€)', type: 'number' },
  { key: 'workshop', label: 'Werkstatt' },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]

export const measurementFields = (sets: WheelSet[]): Field<TireMeasurement>[] => [
  { key: 'date', label: 'Datum', type: 'date', required: true },
  { key: 'km', label: 'Kilometerstand', type: 'number' },
  { key: 'wheelSetId', label: 'Radsatz', type: 'select', options: sets.map((s) => ({ value: s.id, label: s.name })), required: true },
  { key: 'fl', label: 'Profil vorne links (mm)', type: 'number' },
  { key: 'fr', label: 'Profil vorne rechts (mm)', type: 'number' },
  { key: 'rl', label: 'Profil hinten links (mm)', type: 'number' },
  { key: 'rr', label: 'Profil hinten rechts (mm)', type: 'number' },
  { key: 'detailed', label: 'Innen, Mitte und außen einzeln messen', type: 'checkbox' },
  ...WHEELS.flatMap((w) => ZONES.map(([z, zone]): Field<TireMeasurement> => ({ key: `${w}${z}`, label: `${WHEEL_LABEL[w]}, ${zone} (mm)`, type: 'number', show: (v) => Boolean(v.detailed) }))),
  { key: 'pressureFront', label: 'Druck vorne (bar)', type: 'number' },
  { key: 'pressureRear', label: 'Druck hinten (bar)', type: 'number' },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]

export const brakeFields: Field<BrakeRecord>[] = [
  { key: 'date', label: 'Datum', type: 'date', required: true },
  { key: 'km', label: 'Kilometerstand', type: 'number' },
  { key: 'part', label: 'Bauteil', type: 'select', options: ['Beläge', 'Scheiben'], required: true },
  { key: 'axle', label: 'Achse', type: 'select', options: ['vorne', 'hinten'], required: true },
  { key: 'action', label: 'Art', type: 'select', options: ['Kontrolle', 'Wechsel'], required: true },
  { key: 'condition', label: 'Zustand' },
  { key: 'thickness', label: 'Reststärke (mm)', type: 'number' },
  { key: 'cost', label: 'Kosten (€) – nur hier oder in der Wartungshistorie erfassen', type: 'number' },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]

export const CARE_TYPES = ['Außenwäsche', 'Felgenreinigung', 'Innenraumreinigung', 'Lederpflege', 'Alcantara-Pflege', 'Scheibenreinigung', 'Kunststoffpflege', 'Lackversiegelung', 'Unterbodenwäsche', 'Türdichtungspflege']

export const careFields: Field<CareEntry>[] = [
  { key: 'type', label: 'Pflege', suggestions: CARE_TYPES, required: true },
  { key: 'date', label: 'Datum', type: 'date', required: true },
  { key: 'km', label: 'Kilometerstand', type: 'number' },
  { key: 'products', label: 'Verwendete Produkte', type: 'textarea' },
  { key: 'cost', label: 'Kosten (€)', type: 'number' },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]

const isFuel = (v: Record<string, unknown>) => v.category === 'Kraftstoff'

export const fixedFields: Field<Expense>[] = [
  { key: 'category', label: 'Kategorie', type: 'select', options: FIXED_CATEGORIES, required: true },
  { key: 'amount', label: 'Betrag je Zahlung (€)', type: 'number', required: true, min: 0.01 },
  { key: 'interval', label: 'Zahlungsweise', type: 'select', options: INTERVALS, required: true },
  { key: 'date', label: 'Erste Fälligkeit', type: 'date', required: true },
  { key: 'endDate', label: 'Enddatum (einschließlich)', type: 'date' },
  { key: 'notes', label: 'Anbieter oder Notizen', type: 'textarea' },
]

export const expenseFields: Field<Expense>[] = [
  { key: 'category', label: 'Kategorie', type: 'select', options: COST_CATEGORIES, required: true },
  { key: 'date', label: 'Datum', type: 'date', required: true },
  { key: 'amount', label: 'Betrag (€)', type: 'number', required: true },
  { key: 'km', label: 'Kilometerstand', type: 'number' },
  { key: 'liters', label: 'Getankte Liter', type: 'number', min: 0.001, show: isFuel },
  { key: 'fill', label: 'Tankfüllung', type: 'select', options: ['Voll', 'Teil'], show: isFuel },
  { key: 'fuelType', label: 'Kraftstoffart', suggestions: ['Super E5', 'Super E10', 'Super Plus', 'Diesel'], show: isFuel },
  { key: 'station', label: 'Tankstelle', show: isFuel },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]

export const fuelFields: Field<Expense>[] = expenseFields
  .filter(f => f.key !== 'category')
  .map(f => ({ ...f, show: undefined, required: f.required || ['km', 'liters', 'fill'].includes(f.key) }))

export const vehicleFields: Field<Vehicle>[] = [
  { key: 'name', label: 'Bezeichnung', placeholder: 'ohne Angabe: Hersteller und Modell' },
  { key: 'make', label: 'Hersteller' },
  { key: 'model', label: 'Modell' },
  { key: 'generation', label: 'Modellgeneration' },
  { key: 'modelYear', label: 'Modelljahr', type: 'number' },
  { key: 'firstRegistration', label: 'Erstzulassung', type: 'date' },
  { key: 'plate', label: 'Kennzeichen', sensitive: true },
  { key: 'vin', label: 'Fahrzeug-Identifizierungsnummer (FIN)', sensitive: true },
  { key: 'purchaseDate', label: 'Kaufdatum', type: 'date' },
  { key: 'purchasePrice', label: 'Kaufpreis (€) – zählt nicht zu den laufenden Kosten', type: 'number' },
  { key: 'listPrice', label: 'Listenpreis neu (€) – nur zum Vergleich', type: 'number' },
  { key: 'handoverDate', label: 'Fahrzeugübernahme', type: 'date' },
  { key: 'handoverKm', label: 'km-Stand bei Übernahme', type: 'number' },
  { key: 'engine', label: 'Motor' },
  { key: 'powerPs', label: 'Leistung (PS)', type: 'number' },
  { key: 'transmission', label: 'Getriebe' },
  { key: 'drivetrain', label: 'Antrieb' },
  { key: 'fuel', label: 'Kraftstoff' },
  { key: 'color', label: 'Außenfarbe' },
  { key: 'interior', label: 'Innenausstattung' },
  { key: 'equipment', label: 'Ausstattung' },
  { key: 'currentKm', label: 'Aktueller Kilometerstand', type: 'number' },
  { key: 'kmDate', label: 'Stichtag Kilometerstand', type: 'date' },
  { key: 'annualKm', label: 'Geschätzte Jahresfahrleistung (km)', type: 'number' },
  { key: 'consumption', label: 'Ø Verbrauch (l/100 km)', type: 'number' },
  { key: 'drivingProfile', label: 'Fahrprofil', type: 'textarea' },
]

export const soldVehicleFields: Field<Vehicle>[] = [
  { key: 'soldDate', label: 'Verkauft am', type: 'date', required: true },
  { key: 'soldPrice', label: 'Verkaufspreis (€) – zählt nicht zu den laufenden Kosten', type: 'number' },
  { key: 'soldKm', label: 'Kilometerstand beim Verkauf', type: 'number' },
]

export const valuationFields: Field<Valuation>[] = [
  { key: 'date', label: 'Datum der Bewertung', type: 'date', required: true },
  { key: 'km', label: 'Kilometerstand', type: 'number' },
  { key: 'market', label: 'Geschätzter Marktwert (€) – bildet die Wertkurve', type: 'number' },
  { key: 'dealer', label: 'Händlerankauf (€)', type: 'number' },
  { key: 'private', label: 'Privatverkauf (€)', type: 'number' },
  { key: 'source', label: 'Quelle', placeholder: 'z. B. eigene Schätzung, Angebot, Gutachten' },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]

/** Eigene Annahmen für die Szenarien; gespeichert am Fahrzeug. */
export const scenarioFields: Field<Vehicle>[] = [
  { key: 'valueBest', label: 'Optimistisch: Änderung in % pro Jahr', type: 'number', min: -100, placeholder: 'Verlust mit Minuszeichen' },
  { key: 'valueReal', label: 'Realistisch: Änderung in % pro Jahr', type: 'number', min: -100, placeholder: 'Verlust mit Minuszeichen' },
  { key: 'valueWorst', label: 'Pessimistisch: Änderung in % pro Jahr', type: 'number', min: -100, placeholder: 'Verlust mit Minuszeichen' },
  { key: 'valueYears', label: 'Zeitraum in Jahren (1–10)', type: 'number', min: 1, required: true },
]

/** Ausgaben und Wartungen, die sich mit einem Umbau verknüpfen lassen (ohne Zahlungspläne). */
export const linkOptions = (maintenance: MaintenanceEntry[], expenses: Expense[]) => [
  ...maintenance.map((e) => ({ value: e.id, date: e.date, label: `Wartung: ${e.title} · ${fmtDate(e.date)} · ${fmtEur(e.cost)}` })),
  ...expenses.filter((e) => !e.interval).map((e) => ({ value: e.id, date: e.date, label: `Ausgabe: ${e.notes || e.category} · ${fmtDate(e.date)} · ${fmtEur(e.amount)}` })),
].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))

const section = (name: string, fields: Field<Modification>[]) => fields.map((f) => ({ ...f, section: name }))

export const modificationFields = (links: { value: string; label: string }[]): Field<Modification>[] => [
  ...section('Umbau', [
    { key: 'title', label: 'Bezeichnung', required: true },
    { key: 'category', label: 'Kategorie', type: 'select', options: MOD_CATEGORIES, required: true },
    { key: 'status', label: 'Status', type: 'select', options: MOD_STATUS, required: true },
    { key: 'maker', label: 'Hersteller' },
    { key: 'model', label: 'Modell' },
    { key: 'partNumber', label: 'Teilenummer' },
  ]),
  ...section('Kauf und Einbau', [
    { key: 'purchaseDate', label: 'Kaufdatum', type: 'date' },
    { key: 'vendor', label: 'Händler' },
    { key: 'link', label: 'Produktlink', placeholder: 'https://…' },
    { key: 'plannedDate', label: 'Geplanter Einbau', type: 'date' },
    { key: 'installDate', label: 'Einbaudatum', type: 'date' },
    { key: 'km', label: 'Kilometerstand beim Einbau', type: 'number' },
    { key: 'place', label: 'Einbauort am Fahrzeug' },
    { key: 'workshop', label: 'Werkstatt' },
    { key: 'warrantyEnd', label: 'Garantie bis', type: 'date' },
    { key: 'checkDate', label: 'Nachkontrolle am', type: 'date' },
  ]),
  ...section('Kosten', [
    { key: 'price', label: 'Kaufpreis (€)', type: 'number' },
    { key: 'installCost', label: 'Einbaukosten (€)', type: 'number' },
    { key: 'otherCost', label: 'Weitere Kosten (€)', type: 'number' },
    { key: 'soldDate', label: 'Verkauft am', type: 'date', show: (v) => v.status === 'Verkauft' },
    { key: 'soldPrice', label: 'Verkaufserlös (€)', type: 'number', show: (v) => v.status === 'Verkauft' },
    { key: 'refundDate', label: 'Erstattet am', type: 'date', show: (v) => v.status === 'Retourniert' },
    { key: 'refund', label: 'Erstattung (€)', type: 'number', required: true, show: (v) => v.status === 'Retourniert' },
    { key: 'linkedIds', label: 'Verknüpfte Ausgaben oder Wartungen (deren Beträge ersetzen Kaufpreis und Einbaukosten)', type: 'multiselect', options: links, placeholder: 'Noch keine Ausgaben oder Wartungen erfasst.' },
  ]),
  ...section('Zulassung (ohne Angabe: Unbekannt)', [
    ...APPROVALS.flatMap(([key, label]): Field<Modification>[] => [
      { key, label, type: 'select', options: ANSWERS },
      ...(key === 'registered' ? [{ key: 'registeredDate', label: 'Eingetragen am', type: 'date', show: (v) => v.registered === 'Ja' } as Field<Modification>] : []),
    ]),
  ]),
  ...section('Sonstiges', [
    { key: 'notes', label: 'Notizen', type: 'textarea' },
    { key: 'noAutoTasks', label: 'Keine automatischen Aufgaben für diesen Umbau', type: 'checkbox' },
  ]),
]

export const documentFields: Field<DocMeta>[] = [
  { key: 'title', label: 'Titel' },
  { key: 'category', label: 'Kategorie', type: 'select', options: DOC_CATEGORIES },
  { key: 'issuer', label: 'Aussteller' },
  { key: 'docDate', label: 'Dokumentdatum', type: 'date' },
  { key: 'validUntil', label: 'Gültig bis', type: 'date' },
  { key: 'invoiceNumber', label: 'Rechnungsnummer' },
  { key: 'amount', label: 'Betrag (€) – nur zur Info, zählt nicht zu den Kosten', type: 'number' },
  { key: 'km', label: 'Kilometerstand – ändert den Fahrzeugstand nicht', type: 'number' },
  { key: 'tags', label: 'Schlagwörter', placeholder: 'z. B. Garantie, 2026' },
  { key: 'notes', label: 'Notizen', type: 'textarea' },
]
