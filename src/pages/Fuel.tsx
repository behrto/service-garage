import { Attachments } from '../components/Attachments'
import { Crud } from '../components/Crud'
import { Details, PageHeader, Stat } from '../components/ui'
import { fuelFields } from '../features/fields'
import { useData } from '../hooks/useData'
import { fuelStats } from '../lib/calc/fuel'
import { fmtDate, fmtEur, fmtKm, fmtNum, today } from '../lib/format'

const price = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' €/l'
const volume = (n: number) => n.toLocaleString('de-DE') + ' l'

export function Fuel() {
  const { expenses, vehicle } = useData()
  const stats = fuelStats(expenses)
  return (
    <>
      <PageHeader title="Tankbuch" subtitle="Alle Tankungen zählen automatisch zu deinen Kraftstoffkosten." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Ø Verbrauch" value={stats.consumption === undefined ? '–' : fmtNum(stats.consumption)}
          hint={stats.distance ? `l/100 km · ${fmtKm(stats.distance)} gemessen` : 'l/100 km'} />
        <Stat label="Pro 100 km" value={stats.per100 === undefined ? '–' : fmtEur(stats.per100)} hint="Kraftstoff" />
        <Stat label="Ø Literpreis" value={stats.price === undefined ? '–' : price(stats.price)} hint={volume(stats.liters)} />
        <Stat label="Gesamtkosten" value={fmtEur(stats.total)} hint={`Tankungen · ${stats.entries.length}`} />
      </div>
      <p className="mb-4 text-sm text-muted">Der Verbrauch wird zwischen zwei Volltankungen gemessen. Erfasse auch alle Teilbetankungen dazwischen. Fehlende Angaben oder nicht steigende Kilometerstände unterbrechen die Messung.</p>
      <Crud
        table="expenses"
        items={stats.entries}
        fields={fuelFields}
        noun="Tankung"
        template={() => ({ category: 'Kraftstoff' as const, date: today(), km: vehicle.currentKm, fill: 'Voll' as const })}
        title={e => `${fmtDate(e.date)} · ${fmtEur(e.amount)}`}
        empty="Noch keine Tankung erfasst. Starte mit einer Volltankung."
        render={e => {
          const interval = stats.intervals.get(e.id)
          return <>
            <p className="text-sm text-muted">{[fmtKm(e.km), e.fill, e.fuelType, e.station].filter(Boolean).join(' · ')}</p>
            {(!e.fill || !e.liters || e.km === undefined) && <p className="text-sm text-accent-text">Für die Messung bitte Tankdaten ergänzen.</p>}
            {interval && <p className="mt-2 font-semibold text-accent-text">{fmtNum(interval.consumption)} l/100 km auf {fmtKm(interval.km)}</p>}
            <Details items={[['Menge', e.liters ? volume(e.liters) : '–'], ['Literpreis', e.liters ? price(e.amount / e.liters) : '–'], ['Notizen', e.notes ?? '–']]} />
            <Attachments compact table="expenses" id={e.id} title="Tankbeleg" date={e.date} />
          </>
        }}
      />
    </>
  )
}
