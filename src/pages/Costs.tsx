import type { ReactElement } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { fuelStats } from '../lib/calc/fuel'
import { Attachments } from '../components/Attachments'
import { Crud } from '../components/Crud'
import { Details, Empty, PageHeader, Stat } from '../components/ui'
import { schedule } from '../lib/calc/fixed'
import { fixedFields, expenseFields } from '../features/fields'
import { useCosts, useData } from '../hooks/useData'
import { fmtDate, fmtEur, fmtKm, fmtNum, today } from '../lib/format'

const axis = { stroke: '#969cab', fontSize: 12, tickLine: false, axisLine: false } as const
const tooltip = {
  contentStyle: { background: '#1c1f26', border: '1px solid #2a2e37', borderRadius: 8, color: '#f4f4f5' },
  itemStyle: { color: '#f4f4f5' },
  cursor: { fill: '#ffffff10' },
  formatter: (v: unknown) => fmtEur(Number(v)),
}

function Chart({ title, height = 240, children }: { title: string; height?: number; children: ReactElement }) {
  return (
    <section className="card min-w-0">
      <h2 className="mb-3 font-semibold">{title}</h2>
      <ResponsiveContainer width="100%" height={height}>{children}</ResponsiveContainer>
    </section>
  )
}

const bars = (data: object[]) => (
  <BarChart data={data}>
    <CartesianGrid stroke="#2a2e37" vertical={false} />
    <XAxis dataKey="label" {...axis} />
    <YAxis {...axis} width={55} />
    <Tooltip {...tooltip} />
    <Bar dataKey="amount" name="Kosten" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={48} animationDuration={700} animationEasing="cubic-bezier(0.22,1,0.36,1)" />
  </BarChart>
)

export default function Costs() {
  const { expenses, vehicle } = useData()
  const c = useCosts()
  const asOf = today()
  const plans = expenses.filter(e => e.interval).sort((a, b) => b.date.localeCompare(a.date))
  const measured = fuelStats(expenses).consumption
  return (
    <>
      <PageHeader title="Kosten & Auswertungen" subtitle="Berechnet aus Wartung, Reifen, Bremsen, Pflege, Umbauten und Ausgaben" />
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Gesamtkosten" value={fmtEur(c.total)} />
        <Stat label="Dieses Jahr" value={fmtEur(c.thisYear)} />
        <Stat label="Dieser Monat" value={fmtEur(c.thisMonth)} />
        <Stat label="Ø pro Monat" value={fmtEur(c.perMonth)} />
        <Stat label="Ø pro Jahr" value={fmtEur(c.perYear)} />
        <Stat label="Pro km" value={c.perKm === undefined || !c.items.length ? '–' : `${fmtNum(c.perKm * 100)} ct`} hint={`Basis: ${fmtKm(c.drivenKm)}`} />
        <Stat label="Wartung" value={fmtEur(c.service)} />
        <Stat label="Kraftstoff" value={fmtEur(c.fuel)} hint={measured !== undefined ? `Tankbuch · Ø ${fmtNum(measured)} l/100 km` : vehicle.consumption ? `Ø ${fmtNum(vehicle.consumption)} l/100 km` : undefined} />
      </div>
      {c.missing > 0 && <p className="mb-3 text-sm text-muted">{c.missing} Wartungseintrag/-einträge ohne Kostenangabe – die Summen sind entsprechend unvollständig.</p>}
      {c.missingMods > 0 && <p className="mb-3 text-sm text-muted">{c.missingMods} Umbau(ten) mit fehlenden Beträgen – die Summen sind entsprechend unvollständig.</p>}
      {c.undated > 0 && <p className="mb-3 text-sm text-muted">{c.undated} Kostenposten ohne Datum zählen zur Gesamtsumme, erscheinen aber nicht im Zeitverlauf.</p>}

      {c.items.length === 0 ? (
        <Empty>Noch keine Kosten erfasst.</Empty>
      ) : (
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
          <Chart title="Kostenentwicklung (aufsummiert)">
            <LineChart data={c.months}>
              <CartesianGrid stroke="#2a2e37" vertical={false} />
              <XAxis dataKey="label" {...axis} />
              <YAxis {...axis} width={55} />
              <Tooltip {...tooltip} />
              <Line type="monotone" dataKey="total" name="Summe" stroke="var(--accent)" strokeWidth={2.5} dot={c.months.length < 2} animationDuration={1100} animationEasing="cubic-bezier(0.85,0,0.15,1)" />
            </LineChart>
          </Chart>
          <Chart title="Nach Kategorie" height={Math.max(240, c.byCategory.length * 36)}>
            <BarChart data={c.byCategory} layout="vertical">
              <XAxis type="number" {...axis} />
              <YAxis type="category" dataKey="label" width={110} {...axis} />
              <Tooltip {...tooltip} />
              <Bar dataKey="amount" name="Kosten" fill="var(--accent)" radius={[0, 4, 4, 0]} maxBarSize={28} animationDuration={700} animationEasing="cubic-bezier(0.22,1,0.36,1)" />
            </BarChart>
          </Chart>
          <Chart title="Monatliche Ausgaben (letzte 12 Monate)">{bars(c.months.slice(-12))}</Chart>
          <Chart title="Jährliche Ausgaben">{bars(c.years)}</Chart>
        </div>
      )}

      <section className="my-6">
        <h2 className="mb-2 text-lg font-semibold">Versicherung & Kfz-Steuer</h2>
        <p className="mb-3 text-sm text-muted">Jede Rate zählt ab Fälligkeit automatisch zu den Kosten. Bitte nicht zusätzlich als einzelne Ausgabe erfassen. Bei Beitragsänderungen den bisherigen Plan beenden und einen neuen anlegen.</p>
        <Crud
          table="expenses"
          items={plans}
          fields={fixedFields}
          noun="Zahlungsplan"
          template={() => ({ category: 'Versicherung' as const, date: asOf, interval: 'jährlich' as const })}
          title={e => `${e.category} · ${fmtEur(e.amount)} ${e.interval}`}
          empty="Noch keine Zahlungspläne erfasst."
          render={e => {
            const plan = schedule(e, asOf)
            return <>
              <p className="text-sm text-accent-text">{plan.next ? `Nächste Fälligkeit am ${fmtDate(plan.next)}` : 'Keine weiteren Zahlungen'}</p>
              <Details items={[
                ['Ab', fmtDate(e.date)], ['Bis', e.endDate ? fmtDate(e.endDate) : 'unbefristet'],
                ['Umgerechnet pro Monat', fmtEur(plan.monthly)], ['Umgerechnet pro Jahr', fmtEur(plan.annual)],
                ['Bisher fällig', fmtEur(plan.dates.length * e.amount)], ['Notizen', e.notes ?? '–'],
              ]} />
              <Attachments compact table="expenses" id={e.id} title={e.category} date={e.date} />
            </>
          }}
        />
      </section>
      <h2 className="mb-2 text-lg font-semibold">Tanken & einmalige Ausgaben</h2>
      <Crud
        table="expenses"
        items={expenses.filter(e => !e.interval).sort((a, b) => b.date.localeCompare(a.date))}
        fields={expenseFields}
        noun="Ausgabe"
        template={() => ({ date: today(), km: vehicle.currentKm, category: 'Kraftstoff' as const })}
        title={(e) => `${e.category} · ${fmtEur(e.amount)}`}
        empty="Wartungs- und Pflegekosten werden automatisch übernommen. Hier erfasst du alles andere."
        render={(e) => (
          <>
            <p className="text-sm text-muted">{fmtDate(e.date)} · {fmtKm(e.km)}</p>
            {(e.liters || e.notes) && (
              <Details items={[...(e.liters ? ([['Liter', fmtNum(e.liters)], ['Preis je Liter', fmtEur(e.amount / e.liters)]] as [string, string][]) : []), ['Notizen', e.notes ?? '–']]} />
            )}
            <Attachments compact table="expenses" id={e.id} title={e.category} date={e.date} />
          </>
        )}
      />
    </>
  )
}
