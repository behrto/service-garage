import { Printer } from 'lucide-react'
import { PageHeader } from '../components/ui'
import { useData } from '../hooks/useData'
import { cell, sheets } from '../lib/export'
import { fmtDate, today } from '../lib/format'

export function Report() {
  const data = useData()
  return (
    <>
      <PageHeader title="Fahrzeugbericht" subtitle={`Stand ${fmtDate(today())}`}>
        <button className="btn btn-primary no-print" onClick={() => window.print()}><Printer size={16} /> Drucken / Als PDF speichern</button>
      </PageHeader>
      {sheets(data).filter((s) => s.rows.length).map((s) => (
        <section key={s.name} className="mb-6">
          <h2 className="mb-2 text-lg font-semibold">{s.name}</h2>
          <div className="space-y-2">
            {s.rows.map((row, i) => (
              <dl key={i} className="card grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3 print:grid-cols-3">
                {s.columns.filter((c) => cell(row, c) !== '').map((c) => (
                  <div key={c.key} className="min-w-0">
                    <dt className="text-xs text-muted">{c.label}</dt>
                    <dd className="break-words">{c.type === 'date' ? fmtDate(String(cell(row, c))) : String(cell(row, c))}</dd>
                  </div>
                ))}
              </dl>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}
