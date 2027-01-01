import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { KmPoint } from '../lib/calc/mileage'
import { daysBetween, fmtDate, fmtKm, fmtNum } from '../lib/format'

const axis = { stroke: '#969cab', fontSize: 12, tickLine: false, axisLine: false } as const
const month = (t: number) => new Date(t).toLocaleDateString('de-DE', { month: '2-digit', year: '2-digit', timeZone: 'UTC' })

export default function MileageChart({ points }: { points: KmPoint[] }) {
  const first = points[0]
  const last = points[points.length - 1]
  const days = daysBetween(first.date, last.date)
  // Die Zeitachse ist maßstabsgetreu, damit lange Pausen auch lang aussehen.
  const data = points.map((p) => ({ ...p, t: Date.parse(p.date) }))
  return (
    <>
      {days >= 30 && <p className="mb-2 text-sm text-muted">Im Schnitt {fmtKm(Math.round(((last.km - first.km) / days) * 365))} pro Jahr</p>}
      <ResponsiveContainer width="100%" height={240}>
        <LineChart data={data} margin={{ top: 8, right: 12 }}>
          <CartesianGrid stroke="#2a2e37" vertical={false} />
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={month} minTickGap={24} tickMargin={8} {...axis} />
          <YAxis {...axis} width={64} tickFormatter={(v: number) => fmtNum(v)} />
          <Tooltip
            contentStyle={{ background: '#1c1f26', border: '1px solid #2a2e37', borderRadius: 8, color: '#f4f4f5' }}
            itemStyle={{ color: '#f4f4f5' }}
            labelFormatter={(t) => fmtDate(new Date(Number(t)).toISOString())}
            formatter={(v) => fmtKm(Number(v))}
          />
          <Line dataKey="km" name="Stand" stroke="var(--accent)" strokeWidth={2} dot={{ r: 4, fill: 'var(--accent)' }} animationDuration={1100} animationEasing="cubic-bezier(0.85,0,0.15,1)" />
        </LineChart>
      </ResponsiveContainer>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-muted">Werte als Tabelle</summary>
        <table className="mt-2">
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.date}><td className="pr-6">{fmtDate(p.date)}</td><td className="text-right">{fmtKm(p.km)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}
