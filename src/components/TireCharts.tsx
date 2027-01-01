import { useState, type ReactElement } from 'react'
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { TireInfo } from '../hooks/useData'
import { fmtKm, fmtNum } from '../lib/format'
import { Empty } from './ui'

const axis = { stroke: '#969cab', fontSize: 12, tickLine: false, axisLine: false } as const
const tooltip = {
  contentStyle: { background: '#1c1f26', border: '1px solid #2a2e37', borderRadius: 8, color: '#f4f4f5' },
  itemStyle: { color: '#f4f4f5' },
  cursor: { fill: '#ffffff10' },
}
const line = { stroke: 'var(--accent)', strokeWidth: 2, dot: { r: 4, fill: 'var(--accent)' }, animationDuration: 1100 }

function Chart({ title, height = 220, hint, children }: { title: string; height?: number; hint?: string; children: ReactElement }) {
  return (
    <section className="card min-w-0">
      <h2 className="mb-1 font-semibold">{title}</h2>
      {hint && <p className="mb-2 text-sm text-muted">{hint}</p>}
      <ResponsiveContainer width="100%" height={height}>{children}</ResponsiveContainer>
    </section>
  )
}

export default function TireCharts({ tires }: { tires: TireInfo[] }) {
  const measured = tires.filter((t) => t.wear.points.some((p) => p.at !== undefined))
  const [id, setId] = useState('')
  const chosen = measured.find((t) => t.set.id === id) ?? measured.find((t) => t.set.mounted) ?? measured[0]
  const mileage = tires.filter((t) => t.mileage.km !== undefined).map((t) => ({ label: t.set.name + (t.mileage.complete ? '' : ' *'), km: t.mileage.km }))
  const tread = chosen?.wear.points.filter((p) => p.at !== undefined) ?? []
  if (!mileage.length && !chosen) return <Empty>Auswertungen erscheinen, sobald Wechsel oder Profilmessungen mit Kilometerstand erfasst sind.</Empty>
  return (
    <div className="space-y-4">
      {mileage.length > 0 && (
        <Chart title="Laufleistung je Radsatz" height={mileage.length * 44 + 40} hint={tires.some((t) => t.mileage.km !== undefined && !t.mileage.complete) ? '* Mindestwert, es fehlen Kilometerstände' : undefined}>
          <BarChart data={mileage} layout="vertical" margin={{ right: 90 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="label" width={110} {...axis} />
            <Tooltip {...tooltip} formatter={(v) => fmtKm(Number(v))} />
            <Bar dataKey="km" name="Laufleistung" fill="var(--accent)" radius={[0, 4, 4, 0]} maxBarSize={24}>
              <LabelList dataKey="km" position="right" fill="#f4f4f5" fontSize={12} formatter={(v) => fmtKm(Number(v))} />
            </Bar>
          </BarChart>
        </Chart>
      )}
      {measured.length > 1 && (
        <select className="input max-w-72" aria-label="Radsatz für die Profilauswertung" value={chosen?.set.id} onChange={(e) => setId(e.target.value)}>
          {measured.map((t) => <option key={t.set.id} value={t.set.id}>{t.set.name}</option>)}
        </select>
      )}
      {chosen && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Chart title="Profiltiefe" hint={`${chosen.set.name}, Durchschnitt in mm nach gefahrenen Kilometern`}>
            <LineChart data={tread} margin={{ top: 8, right: 16 }}>
              <CartesianGrid stroke="#2a2e37" vertical={false} />
              <XAxis dataKey="at" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(v: number) => fmtNum(v)} minTickGap={30} {...axis} />
              <YAxis domain={[0, 'auto']} width={32} {...axis} />
              <Tooltip {...tooltip} labelFormatter={(v) => fmtKm(Number(v))} formatter={(v) => `${fmtNum(Number(v))} mm`} />
              <Line dataKey="avg" name="Profil" {...line} />
            </LineChart>
          </Chart>
          {chosen.wear.steps.length > 0 && (
            <Chart title="Verschleiß" hint={`${chosen.set.name}, mm je 1.000 km zwischen den Messungen`}>
              <LineChart data={chosen.wear.steps} margin={{ top: 8, right: 16 }}>
                <CartesianGrid stroke="#2a2e37" vertical={false} />
                <XAxis dataKey="at" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(v: number) => fmtNum(v)} minTickGap={30} {...axis} />
                <YAxis domain={[0, 'auto']} width={36} {...axis} tickFormatter={(v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: 2 })} />
                <Tooltip {...tooltip} labelFormatter={(v) => `bis ${fmtKm(Number(v))}`} formatter={(v) => `${Number(v).toLocaleString('de-DE', { maximumFractionDigits: 2 })} mm`} />
                <Line dataKey="rate" name="Je 1.000 km" {...line} />
              </LineChart>
            </Chart>
          )}
        </div>
      )}
    </div>
  )
}
