import { AlertTriangle, CheckCircle2, ChevronRight } from 'lucide-react'
import type { TireInfo } from '../hooks/useData'
import { costPerKm, dotYears, LEGAL_TREAD, wheelStatus } from '../lib/calc/tires'
import { fmtDate, fmtEur, fmtKm, fmtNum, NA, today } from '../lib/format'
import { Details } from './ui'

export const mm = (v?: number) => (v === undefined ? '–' : `${fmtNum(v)} mm`)
export const bar = (v?: number) => (v === undefined ? NA : `${fmtNum(v)} bar`)
const small = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: 2 })

export const mileageText = ({ mileage: m }: TireInfo) =>
  m.km === undefined ? NA : m.complete ? fmtKm(m.km) : `mind. ${fmtKm(m.km)}`

/** Zustand gegenüber gesetzlicher Grenze und persönlicher Schwelle. */
export function treadState({ wear, limit }: TireInfo) {
  const min = wear.latest?.min
  if (min === undefined) return
  if (min < LEGAL_TREAD) return { bad: true, color: 'text-red-300', fill: 'bg-red-400', text: `Unter der gesetzlichen Mindesttiefe von ${fmtNum(LEGAL_TREAD)} mm` }
  if (min < limit) return { bad: true, color: 'text-amber-300', fill: 'bg-amber-400', text: `Unter deiner Warnschwelle von ${fmtNum(limit)} mm` }
  return { bad: false, color: 'text-emerald-300', fill: 'bg-emerald-400', text: `Über deiner Warnschwelle von ${fmtNum(limit)} mm` }
}

function WearBar({ info }: { info: TireInfo }) {
  const state = treadState(info)
  const { latest, points } = info.wear
  if (!state || !latest) return null
  const Icon = state.bad ? AlertTriangle : CheckCircle2
  const full = points.length > 1 ? Math.max(...points.map((p) => p.avg)) : undefined
  const left = full && full > LEGAL_TREAD ? Math.min(100, Math.max(0, ((latest.min - LEGAL_TREAD) / (full - LEGAL_TREAD)) * 100)) : undefined
  return (
    <div className="mt-3">
      {left !== undefined && (
        <div className="mb-1.5 h-2 overflow-hidden rounded-full bg-raised" role="img" aria-label={`Noch ${Math.round(left)} Prozent nutzbares Profil bis zur gesetzlichen Grenze`}>
          <div className={`bar-grow h-full rounded-full ${state.fill}`} style={{ width: `${left}%` }} />
        </div>
      )}
      <p className={`flex items-start gap-1.5 text-xs ${state.color}`}><Icon size={14} className="shrink-0" /> {state.text}{left !== undefined && ` · noch ${Math.round(left)} % nutzbar`}</p>
    </div>
  )
}

export function WheelStatusBadge({ info }: { info: TireInfo }) {
  const status = wheelStatus(info.set)
  const { soldDate, soldPrice } = info.set
  return (
    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${status === 'Montiert' ? 'border-accent bg-accent text-accent-fg' : 'border-line bg-raised'}`}>
      {status}{soldDate && ` am ${fmtDate(soldDate)}`}{soldPrice !== undefined && ` für ${fmtEur(soldPrice)}`}
    </span>
  )
}

export function WheelSetDetails({ info }: { info: TireInfo }) {
  const { set: s, mileage: m, wear } = info
  const perKm = costPerKm(s, m)
  const years = dotYears(s.dot, today())
  const last = m.intervals.findLast((i) => i.fromDate)
  return (
    <>
      <Details
        items={[
          ['Laufleistung', mileageText(info)],
          ['Profil Ø / geringstes', wear.latest ? `${mm(wear.latest.avg)} / ${mm(wear.latest.min)}` : NA],
          ['Letzte Montage', last ? `${fmtDate(last.fromDate)} · ${fmtKm(last.fromKm)}` : NA],
          ['Kaufpreis', fmtEur(s.price)],
          ['Kosten pro km', perKm === undefined ? '–' : `${fmtNum(perKm * 100)} ct`],
          ['Kosten je 1.000 km', perKm === undefined ? '–' : fmtEur(perKm * 1000)],
        ]}
      />
      <WearBar info={info} />
      {!m.complete && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-300">
          <AlertTriangle size={14} className="shrink-0" />
          {m.intervals.length ? 'Laufleistung unvollständig, Details im Verlauf.' : 'Für die Laufleistung fehlt eine Montage mit Kilometerstand.'}
        </p>
      )}
      <details className="group mt-3">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-muted sm:min-h-0 [&::-webkit-details-marker]:hidden">
          <ChevronRight size={16} className="transition-transform group-open:rotate-90" /> Daten, Verschleiß und Verlauf
        </summary>
        <Details
          items={[
            ['Saison', s.season ?? NA],
            ['Reifen', [s.tireMaker, s.tireModel].filter(Boolean).join(' ') || NA],
            ['Größe', s.tireSize ?? NA],
            ['Felge', [s.rimMaker, s.rim, s.rimSize, s.offset && `ET${s.offset}`, s.boltPattern].filter(Boolean).join(' · ') || NA],
            ['Farbe', s.color ?? NA],
            ['Richtdruck v / h', `${bar(s.pressureFront)} / ${bar(s.pressureRear)}`],
            ['DOT / Alter', s.dot ? `${s.dot} · ${years === undefined ? NA : `${fmtNum(years)} Jahre`}` : NA],
            ['Kaufdatum', fmtDate(s.boughtDate)],
            ['Vorlaufleistung', s.initialKm === undefined ? 'nicht angegeben' : fmtKm(s.initialKm)],
            ['Zustand', s.condition ?? NA],
            ['Einlagerung', s.storage ?? NA],
            ['Verschleiß je 1.000 km', wear.per1000 === undefined ? '–' : `${small(wear.per1000)} mm`],
          ]}
        />
        {!s.soldDate && (
          <p className="mt-3 text-sm">
            <span className="text-xs text-muted">Geschätzte Restlaufleistung bis {fmtNum(info.limit)} mm: </span>
            {wear.remainingKm === undefined ? <span className="text-muted">keine Schätzung. {wear.reason}</span> : wear.remainingKm === 0 ? 'Grenze erreicht' : `rund ${fmtKm(wear.remainingKm)}`}
            {wear.remainingKm !== undefined && <span className="block text-xs text-muted">Schätzung aus deinen Messungen. Bitte das Profil weiterhin regelmäßig nachmessen.</span>}
          </p>
        )}
        {m.intervals.length > 0 && (
          <ul className="mt-3 divide-y divide-line border-t border-line text-sm">
            {[...m.intervals].reverse().map((i, n) => (
              <li key={n} className="flex flex-wrap justify-between gap-x-3 py-2">
                <span>{i.fromDate ? fmtDate(i.fromDate) : 'unbekannt'} – {i.open ? 'heute' : i.toDate ? fmtDate(i.toDate) : 'unbekannt'}</span>
                <span className={i.problem ? 'text-amber-300' : 'text-muted'}>{i.problem ?? fmtKm(i.km)}</span>
              </li>
            ))}
          </ul>
        )}
      </details>
      {s.notes && <p className="mt-2 text-sm text-muted">{s.notes}</p>}
    </>
  )
}
