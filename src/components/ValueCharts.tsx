import type { ReactElement, ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { lossByKm, uncertainty, type Scenario, type ValueAnalysis } from '../lib/calc/value'
import { fmtDate, fmtEur, fmtKm, fmtNum } from '../lib/format'

const axis = { stroke: '#969cab', fontSize: 12, tickLine: false, axisLine: false } as const
const tooltip = {
  contentStyle: { background: '#1c1f26', border: '1px solid #2a2e37', borderRadius: 8, color: '#f4f4f5' },
  itemStyle: { color: '#f4f4f5' },
  cursor: { fill: '#ffffff10' },
  formatter: (v: unknown) => fmtEur(Number(v)),
}
const motion = { animationDuration: 1100, animationEasing: 'cubic-bezier(0.85,0,0.15,1)' } as const
// Breit genug für sechsstellige Beträge; der Abstand hält die erste Beschriftung der Zeitachse frei.
const euroAxis = { ...axis, width: 62, tickFormatter: (v: number) => fmtNum(v) }
const inset = { left: 16 }
const dots = { r: 4, fill: 'var(--accent)' }
/** Strichmuster unterscheiden die Szenarien auch ohne Farbe. */
const STYLE = {
  valueBest: { color: '#34d399', dash: '10 4' },
  valueReal: { color: '#60a5fa', dash: '6 4' },
  valueWorst: { color: '#fbbf24', dash: '2 4' },
}

const day = (t: number) => new Date(t).toISOString().slice(0, 10)
const timeAxis = (dates: string[]) => {
  const short = Date.parse(dates.at(-1)!) - Date.parse(dates[0]) < 120 * 864e5
  return {
    ...axis, dataKey: 't', type: 'number' as const, domain: ['dataMin', 'dataMax'] as [string, string], minTickGap: 24, tickMargin: 8, padding: inset,
    tickFormatter: (t: number) => new Date(t).toLocaleDateString('de-DE', { ...(short ? { day: '2-digit' } : {}), month: '2-digit', year: '2-digit', timeZone: 'UTC' }),
  }
}

function Chart({ title, hint, legend, children }: { title: string; hint?: string; legend?: ReactNode; children: ReactElement }) {
  return (
    <section className="card min-w-0">
      <h2 className="mb-1 font-semibold">{title}</h2>
      {hint && <p className="mb-2 text-sm text-muted">{hint}</p>}
      {legend}
      <ResponsiveContainer width="100%" height={240}>{children}</ResponsiveContainer>
    </section>
  )
}

function Legend({ items }: { items: { label: string; color: string; dash?: string }[] }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <svg width="22" height="4" aria-hidden="true"><line x1="0" y1="2" x2="22" y2="2" stroke={i.color} strokeWidth="3" strokeDasharray={i.dash} /></svg>
          {i.label}
        </li>
      ))}
    </ul>
  )
}

/** Wert im Zeitverlauf, gestrichelt fortgeschrieben mit den eigenen Annahmen. */
function ValueOverTime({ analysis, plans }: { analysis: ValueAnalysis; plans: Scenario[] }) {
  const { start, points, sold } = analysis
  const known = start && start.date < (points[0]?.date ?? '') ? [start, ...points] : points
  const rows = new Map<string, Record<string, number>>()
  const row = (date: string) => rows.get(date) ?? rows.set(date, { t: Date.parse(date) }).get(date)!
  for (const p of known) row(p.date).value = p.value
  for (const s of plans) for (const v of s.values) row(v.date)[s.key] = v.value
  const dates = [...rows.keys()].sort()
  if (dates.length < 2) return null
  return (
    <Chart title="Wert im Zeitverlauf" hint={`In Euro, aus deinen Angaben${sold ? '; der letzte Punkt ist der Verkaufspreis' : ''}. ${plans.length ? 'Gestrichelt: Annahmen, keine Vorhersage.' : ''}`}
      legend={plans.length > 0 && <Legend items={[{ label: 'Eigene Angaben', color: 'var(--accent)' }, ...plans.map((s) => ({ label: `${s.label} (Annahme)`, ...STYLE[s.key] }))]} />}>
      <LineChart data={dates.map((d) => rows.get(d)!)} margin={{ top: 8, right: 16 }}>
        <CartesianGrid stroke="#2a2e37" vertical={false} />
        <XAxis {...timeAxis(dates)} />
        <YAxis {...euroAxis} domain={[0, 'auto']} />
        <Tooltip {...tooltip} labelFormatter={(t) => fmtDate(day(Number(t)))} />
        <Line dataKey="value" name="Wert" stroke="var(--accent)" strokeWidth={2.5} dot={dots} connectNulls {...motion} />
        {plans.map((s) => <Line key={s.key} dataKey={s.key} name={`${s.label} (Annahme)`} stroke={STYLE[s.key].color} strokeWidth={2} strokeDasharray={STYLE[s.key].dash} dot={false} connectNulls isAnimationActive={false} />)}
      </LineChart>
    </Chart>
  )
}

export default function ValueCharts({ analysis, plans }: { analysis: ValueAnalysis; plans: Scenario[] }) {
  const { costs, end } = analysis
  const timeline = (costs?.timeline ?? []).map((p) => ({ ...p, t: Date.parse(p.date) }))
  const dated = new Set(timeline.map((p) => p.date)).size >= 2
  const byKm = lossByKm(analysis)
  const months = costs?.months.slice(-24) ?? []
  const gain = analysis.loss !== undefined && analysis.loss < 0
  const lossName = gain ? 'Wertverlust (negativ = Zuwachs)' : 'Wertverlust'
  const gainHint = gain ? '. Negative Werte sind ein Zuwachs' : ''
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {end && <ValueOverTime analysis={analysis} plans={plans} />}
      {dated && (
        <Chart title="Kumulierter Wertverlust" hint={`Kaufpreis minus Wert je Stichtag, in Euro${gainHint}`}>
          <LineChart data={timeline} margin={{ top: 8, right: 16 }}>
            <CartesianGrid stroke="#2a2e37" vertical={false} />
            <XAxis {...timeAxis(timeline.map((p) => p.date))} />
            <YAxis {...euroAxis} />
            <Tooltip {...tooltip} labelFormatter={(t) => fmtDate(day(Number(t)))} />
            <Line dataKey="loss" name={lossName} stroke="var(--accent)" strokeWidth={2} dot={dots} {...motion} />
          </LineChart>
        </Chart>
      )}
      {byKm.length >= 2 && (
        <Chart title="Wertverlust nach Laufleistung" hint={`In Euro, nach Kilometerstand${gainHint}`}>
          <LineChart data={byKm} margin={{ top: 8, right: 24 }}>
            <CartesianGrid stroke="#2a2e37" vertical={false} />
            <XAxis dataKey="km" padding={inset} type="number" domain={['dataMin', 'dataMax']} tickFormatter={(v: number) => fmtNum(v)} minTickGap={24} tickMargin={8} {...axis} />
            <YAxis {...euroAxis} />
            <Tooltip {...tooltip} labelFormatter={(v) => fmtKm(Number(v))} />
            <Line dataKey="loss" name={lossName} stroke="var(--accent)" strokeWidth={2} dot={dots} {...motion} />
          </LineChart>
        </Chart>
      )}
      {dated && (
        <Chart title="Betriebskosten und Wertverlust" hint={`Aufsummiert seit dem Kauf, in Euro${costs && uncertainty(costs) ? '; Betriebskosten unvollständig' : ''}`}
          legend={<Legend items={[{ label: 'Laufende Ausgaben', color: '#60a5fa', dash: '6 4' }, { label: lossName, color: 'var(--accent)' }]} />}>
          <LineChart data={timeline} margin={{ top: 8, right: 16 }}>
            <CartesianGrid stroke="#2a2e37" vertical={false} />
            <XAxis {...timeAxis(timeline.map((p) => p.date))} />
            <YAxis {...euroAxis} />
            <Tooltip {...tooltip} labelFormatter={(t) => fmtDate(day(Number(t)))} />
            <Line dataKey="running" name="Laufende Ausgaben" stroke="#60a5fa" strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3, fill: '#60a5fa' }} {...motion} />
            <Line dataKey="loss" name={lossName} stroke="var(--accent)" strokeWidth={2} dot={dots} {...motion} />
          </LineChart>
        </Chart>
      )}
      {months.length >= 2 && (
        <Chart title="Monatliche Gesamtkosten" hint={`In Euro. Der Wertverlust ist zwischen zwei Bewertungen gleichmäßig nach Tagen verteilt.${(costs?.months.length ?? 0) > 24 ? ' Gezeigt sind die letzten 24 Monate.' : ''}`}
          legend={<Legend items={[{ label: 'Laufende Ausgaben', color: '#60a5fa' }, { label: lossName, color: 'var(--accent)' }]} />}>
          <BarChart data={months} stackOffset="sign">
            <CartesianGrid stroke="#2a2e37" vertical={false} />
            <XAxis dataKey="label" {...axis} minTickGap={8} />
            <YAxis {...euroAxis} />
            <Tooltip {...tooltip} />
            <Bar dataKey="running" name="Laufende Ausgaben" stackId="m" fill="#60a5fa" maxBarSize={48} />
            <Bar dataKey="loss" name={lossName} stackId="m" fill="var(--accent)" maxBarSize={48} />
          </BarChart>
        </Chart>
      )}
    </div>
  )
}
