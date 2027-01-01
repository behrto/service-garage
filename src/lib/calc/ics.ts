/** Kalenderdatei nach RFC 5545 mit ganztägigen Terminen: unabhängig von Zeitzone und Sommerzeit. */
import { addDays } from '../format'
import { KIND_LABEL, type Reminder } from './reminders'

export interface CalendarEvent {
  uid: string
  date: string
  title: string
  description?: string
  alarmDays: number
}

export const escapeText = (text: string) =>
  text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n?|\n/g, '\\n')
    // Übrige Steuerzeichen sind nicht erlaubt.
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')

/** Umbruch nach höchstens 75 Oktetten, ohne ein Zeichen zu zerteilen. Folgezeilen beginnen mit Leerzeichen. */
export function fold(line: string) {
  const encoder = new TextEncoder()
  let out = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > 75) {
      out += '\r\n '
      size = 1
    }
    out += char
    size += bytes
  }
  return out
}

const day = (iso: string) => iso.replaceAll('-', '')

export function buildIcs(events: CalendarEvent[], now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Service Garage//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH']
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day(e.date)}`,
      // Das Ende zählt nicht mit: Ein eintägiger Termin endet am Folgetag.
      `DTEND;VALUE=DATE:${day(addDays(e.date, 1))}`,
      `SUMMARY:${escapeText(e.title)}`,
      ...(e.description ? [`DESCRIPTION:${escapeText(e.description)}`] : []),
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(e.title)}`,
      `TRIGGER:${e.alarmDays > 0 ? `-P${e.alarmDays}D` : 'PT0S'}`,
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

/** Aus Kilometern geschätzt ist ein Termin nur, wenn es kein festes Datum gibt. */
export const isEstimate = (r: Reminder) => !r.date && Boolean(r.estimate)

/** Feste Kennung je Frist, damit ein erneuter Export als derselbe Termin erkannt werden kann. */
export const uidOf = (r: Pick<Reminder, 'id'>) => `${r.id.replace(/[^A-Za-z0-9.-]+/g, '-')}@service-garage`

export function calendarEvent(r: Reminder, neutral: boolean): CalendarEvent | undefined {
  const date = r.date ?? r.estimate
  if (!date) return
  const title = neutral ? 'Fahrzeugtermin' : `${r.publicTitle} – ${r.publicVehicle}`
  return {
    uid: uidOf(r),
    date,
    title: isEstimate(r) ? `${title} (geschätzt)` : title,
    description: neutral ? undefined : [KIND_LABEL[r.kind], isEstimate(r) && 'Aus Kilometern geschätzt, das Datum kann abweichen.'].filter(Boolean).join('. '),
    alarmDays: r.leadDays,
  }
}
