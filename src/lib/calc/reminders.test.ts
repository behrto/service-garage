import { describe, expect, it } from 'vitest'
import { defaultSettings, defaultTasks } from '../../data/defaults'
import type { Attachment, Expense, Modification, RecurringTask, TireMeasurement, Vehicle, WheelSet } from '../../types'
import { buildIcs, calendarEvent, escapeText, fold, uidOf } from './ics'
import { dateStage, inQuietHours, isHidden, markShown, nextOn, notificationText, reminders, tireDeadline, unshown, type Reminder, type ReminderSources } from './reminders'

// Zeitumstellung und Mitternacht werden in deutscher Ortszeit geprüft.
const env = (globalThis as unknown as { process: { env: Record<string, string> } }).process.env
env.TZ = 'Europe/Berlin'

const base = (id: string) => ({ id, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })
const car = (extra: Partial<Vehicle> = {}): Vehicle => ({ ...base('vehicle'), name: 'Testwagen', currentKm: 30000, ...extra })
const task = (id: string, extra: Partial<RecurringTask> = {}): RecurringTask => ({ ...base(id), title: id, category: 'Allgemein', priority: 'mittel', ...extra })
const once = (id: string, targetDate?: string, extra: Partial<RecurringTask> = {}) => task(id, { once: true, targetDate, ...extra })
const set = (id: string, season: WheelSet['season'], mounted = false, extra: Partial<WheelSet> = {}): WheelSet => ({ ...base(id), name: id, season, mounted, ...extra })
const mod = (id: string, extra: Partial<Modification> = {}): Modification => ({ ...base(id), title: id, category: 'Exterieur', status: 'Verbaut', linkedIds: [], ...extra })
const doc = (id: string, extra: Partial<Attachment> = {}): Attachment => ({ ...base(id), name: `${id}.pdf`, mime: 'application/pdf', size: 1, links: [], linkIds: [], ...extra })
const fixed = (id: string, extra: Partial<Expense> = {}): Expense => ({ ...base(id), category: 'Versicherung', amount: 100, date: '2026-03-01', interval: 'jährlich', ...extra })

const src = (extra: Partial<ReminderSources> = {}): ReminderSources =>
  ({ vehicle: [car()], tasks: [], maintenance: [], wheelSets: [], tireChanges: [], measurements: [], expenses: [], modifications: [], attachments: [], ...extra })
const settings = defaultSettings() // 1.000 km, 30 Tage
const TODAY = '2026-06-15'
const run = (s: Partial<ReminderSources>, config: Partial<typeof settings> = {}, today = TODAY) => reminders(src(s), { ...settings, ...config }, today)
const one = (s: Partial<ReminderSources>, config: Partial<typeof settings> = {}, today = TODAY) => {
  const list = run(s, config, today)
  expect(list).toHaveLength(1)
  return list[0]
}

describe('Arten', () => {
  it('Ölwechsel aus Historie, nach Kilometern und Monaten', () => {
    const oil = task('t-oil-change', { key: 'oil-change', title: 'Ölwechsel', linkOil: true, kmMin: 10000, months: 12 })
    const r = one({ tasks: [oil], maintenance: [{ ...base('m'), title: 'Öl', category: 'Ölwechsel', date: '2026-01-10', km: 20500 }] })
    expect(r).toMatchObject({ kind: 'oil', stage: 'soon', km: 30500, kmLeft: 500, date: '2027-01-10' })
  })

  it('Inspektion, Wartungsaufgaben und eigene Aufgaben', () => {
    const list = run({ tasks: [once('Große Inspektion', '2026-06-20'), task('t-battery', { key: 'battery', months: 12, lastDate: '2025-06-01' }), once('Eigenes', '2026-07-01')] })
    expect(list.map((r) => [r.title, r.kind, r.stage])).toEqual([['t-battery', 'maintenance', 'overdue'], ['Große Inspektion', 'inspection', 'soon'], ['Eigenes', 'own', 'soon']])
  })

  it('HU nach Datum', () => {
    expect(one({ tasks: [task('t-hu', { key: 'hu', targetDate: '2026-06-30' })] })).toMatchObject({ kind: 'hu', stage: 'soon', daysLeft: 15, link: '/' })
  })

  it('Versicherung und Kfz-Steuer: nur die nächste Rate, auch am Fälligkeitstag', () => {
    const list = run({ expenses: [fixed('a', { date: '2025-07-01' }), fixed('b', { category: 'Kfz-Steuer', date: '2025-06-15' })] })
    expect(list.map((r) => [r.kind, r.date, r.stage])).toEqual([['tax', '2026-06-15', 'soon'], ['insurance', '2026-07-01', 'soon']])
    expect(run({ expenses: [fixed('x', { date: '2025-03-01', endDate: '2026-03-01' })] })).toEqual([])
    // Monatliche Raten werden nicht dauerhaft als fällig gemeldet.
    expect(one({ expenses: [fixed('m', { interval: 'monatlich', date: '2026-01-05' })] })).toMatchObject({ date: '2026-07-05', stage: 'later', leadDays: 8 })
  })

  it('Reifenwechsel nur mit beiden Radsätzen und dem anderen montiert', () => {
    const both = [set('S', 'Sommer', true), set('W', 'Winter')]
    expect(one({ wheelSets: both }, {}, '2026-10-01')).toMatchObject({ kind: 'tireChange', date: '2026-10-15', stage: 'soon', title: 'Auf Winterräder wechseln' })
    expect(run({ wheelSets: [set('S', 'Sommer', true)] })).toEqual([])
    expect(run({ wheelSets: [set('G', 'Ganzjahr', true), set('W', 'Winter')] })).toEqual([])
    expect(run({ wheelSets: [set('S', 'Sommer', true), set('W', 'Winter', false, { soldDate: '2026-01-01' })] })).toEqual([])
    expect(run({ wheelSets: [set('S', 'Sommer'), set('W', 'Winter')] })).toEqual([])
  })

  it('Stichtage: pünktlich, verpasst, früh gewechselt, eigene Werte', () => {
    expect(tireDeadline('Sommer', '2026-06-15').date).toBe('2026-10-15')
    expect(tireDeadline('Sommer', '2026-10-15').date).toBe('2026-10-15')
    expect(tireDeadline('Sommer', '2026-11-20').date).toBe('2026-10-15')
    expect(tireDeadline('Winter', '2027-05-01').date).toBe('2027-04-01')
    // Kurz vor dem Stichtag schon auf Sommer gewechselt: erst wieder im Herbst.
    expect(tireDeadline('Sommer', '2026-03-20').date).toBe('2026-10-15')
    expect(tireDeadline('Winter', '2026-10-01').date).toBe('2027-04-01')
    expect(tireDeadline('Winter', '2026-06-15', '05-01', '11-01').date).toBe('2026-05-01')
  })

  it('Profiltiefe an der Warnschwelle und gesetzlich', () => {
    const m = (min: number): TireMeasurement => ({ ...base('me'), date: '2026-05-01', wheelSetId: 'S', fl: min, fr: 5, rl: 5, rr: 5 })
    const s = [set('S', 'Sommer', true)]
    expect(one({ wheelSets: s, measurements: [m(3)] })).toMatchObject({ kind: 'tread', stage: 'soon', signature: '2026-05-01|3' })
    expect(one({ wheelSets: s, measurements: [m(1.6)] }).stage).toBe('overdue')
    expect(run({ wheelSets: s, measurements: [m(3.1)] })).toEqual([])
    expect(run({ wheelSets: s })).toEqual([])
  })

  it('Garantie, Eintragung und Dokumente', () => {
    const list = run({
      modifications: [mod('Spoiler', { warrantyEnd: '2026-07-15', regRequired: 'Ja' })],
      attachments: [doc('police', { title: 'Police', category: 'Versicherung', validUntil: '2026-06-01' }), doc('bild', { kind: 'vehicle', validUntil: '2026-06-01' }), doc('ohne')],
    })
    expect(list.map((r) => [r.kind, r.stage, r.date])).toEqual([['document', 'overdue', '2026-06-01'], ['warranty', 'soon', '2026-07-15'], ['registration', 'open', undefined]])
    expect(run({ modifications: [mod('alt', { warrantyEnd: '2026-06-01' })] })).toEqual([])
    expect(run({ modifications: [mod('weg', { status: 'Verkauft', warrantyEnd: '2026-07-01' })] })).toEqual([])
  })
})

describe('keine Dopplung', () => {
  const m = mod('m1', { warrantyEnd: '2026-07-01', regRequired: 'Ja' })
  const auto = (kind: string, extra: Partial<RecurringTask> = {}) => once(`mod-m1-${kind}`, kind === 'garantie' ? '2026-07-01' : undefined, { sourceId: 'm1', title: kind, ...extra })

  it('Aufgabe eines Umbaus ersetzt die Frist aus dem Umbau', () => {
    const list = run({ modifications: [m], tasks: [auto('garantie'), auto('eintragung')] })
    expect(list.map((r) => [r.kind, r.title, r.stage])).toEqual([['warranty', 'garantie', 'soon'], ['registration', 'eintragung', 'open']])
  })

  it('erledigte und selbst gelöschte Aufgaben bleiben stumm, automatisch entfernte nicht', () => {
    expect(run({ modifications: [m], tasks: [auto('garantie', { lastDate: '2026-06-01' }), auto('eintragung', { deletedAt: 'x' })] })).toEqual([])
    expect(run({ modifications: [m], tasks: [auto('garantie', { deletedAt: 'x', autoRemoved: true })] })).toHaveLength(2)
  })

  it('Dokument zur selben Frist zählt nicht zusätzlich', () => {
    const hu = task('t-hu', { key: 'hu', targetDate: '2026-06-30' })
    const report = doc('hu', { category: 'HU-/AU-Bericht', validUntil: '2026-06-12' })
    expect(run({ tasks: [hu], attachments: [report] }).map((r) => r.kind)).toEqual(['hu'])
    const proof = doc('g', { category: 'Garantie', validUntil: '2026-07-01' })
    const linked = doc('r', { validUntil: '2026-07-01', links: [{ table: 'modifications', id: 'm1' }] })
    expect(run({ modifications: [mod('m1', { warrantyEnd: '2026-07-01' })], attachments: [proof, linked] }).map((r) => r.kind)).toEqual(['warranty'])
    // Anderes Datum ist eine eigene Frist.
    expect(run({ tasks: [hu], attachments: [doc('n', { category: 'HU-/AU-Bericht', validUntil: '2027-06-30' })] })).toHaveLength(2)
  })

  it('jede Kennung kommt genau einmal vor', () => {
    const list = run({ tasks: defaultTasks().map((t) => ({ ...t, lastDate: '2020-01-01', lastKm: 1 })), modifications: [m], wheelSets: [set('S', 'Sommer', true), set('W', 'Winter')] })
    expect(new Set(list.map((r) => r.id)).size).toBe(list.length)
  })
})

describe('Grenzen und fehlende Werte', () => {
  it('Vorwarnzeit in Tagen: Standard, je Art, Grenze inklusive', () => {
    const t = [once('a', '2026-07-15')] // 30 Tage
    expect(one({ tasks: t }).stage).toBe('soon')
    expect(one({ tasks: t }, { soonDays: 29 }).stage).toBe('later')
    expect(one({ tasks: t }, { reminders: { kinds: { own: { days: 14 } } } }).stage).toBe('later')
    expect(one({ tasks: t }, { soonDays: 1, reminders: { kinds: { own: { days: 30 } } } }).stage).toBe('soon')
    expect(one({ tasks: [once('h', TODAY)] }, { reminders: { kinds: { own: { days: 0 } } } }).stage).toBe('soon')
  })

  it('Vorwarnzeit in Kilometern: Grenze inklusive, darüber überfällig', () => {
    const at = (km: number, config = {}) => one({ tasks: [once('k', undefined, { targetKm: km })] }, config).stage
    expect([at(31000), at(31001), at(30000), at(29999)]).toEqual(['soon', 'later', 'soon', 'overdue'])
    expect(at(30500, { reminders: { kinds: { own: { km: 100 } } } })).toBe('later')
    expect(at(32000, { reminders: { kinds: { own: { km: 2000 } } } })).toBe('soon')
  })

  it('fehlende Werte gelten nie als 0', () => {
    expect(run({ vehicle: [car({ currentKm: undefined })], tasks: [once('k', undefined, { targetKm: 100 })] })[0]).toMatchObject({ stage: 'later', kmLeft: undefined })
    // Ohne Intervall, ohne letzte Durchführung oder ohne Termin gibt es keine Frist.
    expect(run({ tasks: [task('a'), task('b', { months: 6 }), task('c', { kmMin: 100 }), once('d')] })).toEqual([])
  })

  it('Schaltjahr und Monatsende', () => {
    expect(one({ tasks: [task('j', { months: 12, lastDate: '2024-02-29' })] }, {}, '2025-02-28')).toMatchObject({ date: '2025-02-28', stage: 'soon', daysLeft: 0 })
    expect(one({ tasks: [task('m', { months: 1, lastDate: '2026-01-31' })] }, {}, '2026-03-01')).toMatchObject({ date: '2026-02-28', stage: 'overdue' })
    expect(one({ expenses: [fixed('e', { interval: 'monatlich', date: '2028-01-31' })] }, {}, '2028-02-01').date).toBe('2028-02-29')
    expect(nextOn('02-29', '2027-01-01')).toBe('2027-02-28')
    expect(nextOn('02-29', '2028-01-01')).toBe('2028-02-29')
    expect(dateStage('2028-03-01', '2028-02-28', 2)).toBe('soon')
    expect(dateStage('2028-03-01', '2028-02-28', 1)).toBe('later')
    // Über die Zeitumstellung bleiben es ganze Tage.
    expect(one({ tasks: [once('z', '2026-03-30')] }, {}, '2026-03-28').daysLeft).toBe(2)
  })

  it('verkaufte, archivierte und mehrere Fahrzeuge', () => {
    const vehicle = [car(), car({ id: 'b', name: 'Zweitwagen' }), car({ id: 'c', status: 'Verkauft' }), car({ id: 'd', status: 'Archiviert' }), car({ id: 'e', deletedAt: 'x' })]
    const tasks = vehicle.map((v) => once(`t-${v.id}`, '2026-06-20', { vehicleId: v.id }))
    expect(run({ vehicle, tasks }).map((r) => [r.vehicle, r.title])).toEqual([['Zweitwagen', 't-b'], ['Testwagen', 't-vehicle']])
  })

  it('Arten lassen sich abschalten', () => {
    expect(run({ tasks: [once('a', TODAY)] }, { reminders: { kinds: { own: { off: true } } } })).toEqual([])
  })
})

describe('Ausblenden, Ruhezeit und einmal je Stufe', () => {
  const list = (date: string, today = TODAY) => run({ tasks: [once('a', date)] }, {}, today)

  it('ausgeblendet nur, bis sich die Frist ändert', () => {
    const [r] = list('2026-06-20')
    const hidden = { [r.id]: r.signature }
    expect(isHidden(list('2026-06-20', '2026-06-25')[0], hidden)).toBe(true)
    expect(isHidden(list('2026-06-21')[0], hidden)).toBe(false)
  })

  it('jede Stufe einmal, neue Frist erneut', () => {
    const soon = list('2026-06-20')
    let shown = markShown({}, unshown(soon, {}, {}))
    expect(unshown(soon, shown, {})).toEqual([])
    const late = list('2026-06-20', '2026-06-21')
    expect(unshown(late, shown, {})).toHaveLength(1)
    shown = markShown(shown, late)
    expect(unshown(late, shown, {})).toEqual([])
    expect(unshown(soon, shown, {})).toEqual([])
    expect(unshown(list('2026-06-25'), shown, {})).toHaveLength(1)
    expect(unshown(soon, {}, { [soon[0].id]: soon[0].signature })).toEqual([])
    expect(unshown(list('2027-01-01'), {}, {})).toEqual([])
    expect(unshown(run({ modifications: [mod('m', { regRequired: 'Ja' })] }), {}, {})).toEqual([])
  })

  it('Ruhezeit über Mitternacht und bei Zeitumstellung', () => {
    const night = { from: '22:00', to: '07:00' }
    const at = (iso: string, q = night) => inQuietHours(new Date(iso), q)
    expect([at('2026-06-15T21:59'), at('2026-06-15T22:00'), at('2026-06-16T00:00'), at('2026-06-16T06:59'), at('2026-06-16T07:00')]).toEqual([false, true, true, true, false])
    expect([at('2026-06-15T12:30', { from: '12:00', to: '13:00' }), at('2026-06-15T13:00', { from: '12:00', to: '13:00' })]).toEqual([true, false])
    expect(at('2026-06-15T03:00', { from: '08:00', to: '08:00' })).toBe(false)
    expect(at('2026-06-15T03:00', { from: '', to: '07:00' })).toBe(false)
    // 29.03.2026, 01:00 UTC: die Uhr springt von 02:00 auf 03:00. 25.10.: 02:00 kommt zweimal.
    expect(new Date('2026-03-29T01:00:00Z').getHours()).toBe(3)
    const small = { from: '02:00', to: '03:00' }
    expect([at('2026-03-29T00:59:00Z', small), at('2026-03-29T01:00:00Z', small)]).toEqual([false, false])
    expect([at('2026-10-25T00:30:00Z', small), at('2026-10-25T01:30:00Z', small), at('2026-10-25T02:30:00Z', small)]).toEqual([true, true, false])
    expect(at('2026-03-29T04:30:00Z')).toBe(true)
    expect(at('2026-03-29T05:00:00Z')).toBe(false)
  })

  it('neutraler und ausführlicher Hinweistext, zusammengefasst', () => {
    const many = run({ tasks: [1, 2, 3, 4, 5, 6].map((i) => once(`a${i}`, TODAY)) })
    const neutral = notificationText(many, false)
    expect(neutral.body).toContain('6 Fristen stehen an')
    expect(JSON.stringify(neutral)).not.toMatch(/Testwagen|a1/)
    expect(notificationText(many, true).body.split('\n')).toHaveLength(5)
    expect(notificationText(many.slice(0, 1), false).body).toContain('1 Frist steht an')
  })
})

describe('Kalenderdatei', () => {
  const secrets = { plate: 'XY-AB 1234', vin: 'TESTVIN0000000001' }
  const data: Partial<ReminderSources> = {
    vehicle: [car({ name: 'Flitzer xy ab1234', ...secrets })],
    tasks: [once('t1', '2026-06-20', { title: `Prüfung ${secrets.vin}, Beleg RE-55555; Öl` })],
    attachments: [doc('d', { title: 'Police VS-999999', category: 'Versicherung', validUntil: '2026-07-01', invoiceNumber: 'RE-55555' })],
  }
  const events = (neutral: boolean) => run(data).map((r) => calendarEvent(r, neutral)!)

  it('nennt nie Kennzeichen, FIN oder Nummern aus Dokumenten', () => {
    const text = buildIcs(events(false)).replace(/\r\n /g, '') + JSON.stringify(notificationText(run(data), true))
    expect(text).not.toMatch(/XY.?AB.?1234|TESTVIN|RE-55555|VS-999999/i)
    expect(text).toContain('Versicherung läuft ab')
    expect(buildIcs(events(true))).not.toMatch(/Flitzer|Prüfung|Versicherung/)
  })

  it('ganztägig mit DTEND am Folgetag, Erinnerung nach Vorwarnzeit, CRLF', () => {
    const text = buildIcs([{ uid: 'a@service-garage', date: '2028-02-28', title: 'T', alarmDays: 7 }, { uid: 'b@service-garage', date: '2026-12-31', title: 'T', alarmDays: 0 }], new Date('2026-06-15T10:11:12.345Z'))
    expect(text).toContain('DTSTART;VALUE=DATE:20280228\r\nDTEND;VALUE=DATE:20280229')
    expect(text).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101')
    expect(text).toContain('DTSTAMP:20260615T101112Z')
    expect(text).toContain('TRIGGER:-P7D')
    expect(text).toContain('TRIGGER:PT0S')
    expect(text.split('\r\n').join('')).not.toMatch(/[\r\n]/)
    expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })

  it('faltet nach 75 Oktetten, ohne Umlaute oder Emojis zu zerteilen', () => {
    for (const line of ['A'.repeat(200), `SUMMARY:${'ä€'.repeat(80)}`, `x${'🚗'.repeat(60)}`, 'B'.repeat(75)]) {
      const parts = fold(line).split('\r\n')
      for (const p of parts) expect(new TextEncoder().encode(p).length).toBeLessThanOrEqual(75)
      expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true)
      expect(parts.map((p, i) => (i ? p.slice(1) : p)).join('')).toBe(line)
    }
    expect(fold('B'.repeat(75))).not.toContain('\r\n')
  })

  it('maskiert Sonderzeichen und verhindert eingeschleuste Zeilen', () => {
    expect(escapeText('a\\b;c,d\ne\r\nf\rg\u0007')).toBe('a\\\\b\\;c\\,d\\ne\\nf\\ng')
    const text = buildIcs([{ uid: 'u', date: TODAY, title: 'x\r\nEND:VEVENT', alarmDays: 1 }])
    expect(text.match(/^END:VEVENT/gm)).toHaveLength(1)
  })

  it('Kennung bleibt je Frist gleich, auch wenn sich Datum oder Titel ändern', () => {
    const a = run({ tasks: [once('t1', '2026-06-20')] })[0]
    const b = run({ tasks: [once('t1', '2026-09-01', { title: 'neu' })] })[0]
    expect(uidOf(a)).toBe(uidOf(b))
    expect(uidOf(a)).toBe('vehicle-tasks-t1@service-garage')
    const other = run({ vehicle: [car({ id: 'b' })], tasks: [once('t1', '2026-06-20', { vehicleId: 'b' })] })[0]
    expect(uidOf(other)).not.toBe(uidOf(a))
  })

  it('schätzt nur ohne festes Datum und kennzeichnet das', () => {
    const r = run({ vehicle: [car({ annualKm: 10000 })], tasks: [once('k', undefined, { targetKm: 31000 })] })[0] as Reminder
    expect(r.date).toBeUndefined()
    expect(calendarEvent(r, false)!.title).toContain('(geschätzt)')
    expect(calendarEvent(r, true)!.title).toBe('Fahrzeugtermin (geschätzt)')
    expect(calendarEvent(run({ modifications: [mod('m', { regRequired: 'Ja' })] })[0], false)).toBeUndefined()
  })
})
