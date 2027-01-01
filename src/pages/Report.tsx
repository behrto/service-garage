import { Printer } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageHeader } from '../components/ui'
import { useData } from '../hooks/useData'
import { cell, fileSuffix, sheets } from '../lib/export'
import { vehicleLabel } from '../lib/calc/vehicles'
import { fmtDate, today } from '../lib/format'

export function Report() {
  const data = useData()
  const [sensitive, setSensitive] = useState(false)
  const suffix = fileSuffix(data)
  // Der Seitentitel wird beim Speichern als PDF zum Dateinamen.
  useEffect(() => {
    if (!suffix) return
    const title = document.title
    document.title = `Fahrzeugbericht${suffix}-${today()}`
    return () => { document.title = title }
  }, [suffix])
  return (
    <>
      <PageHeader title="Fahrzeugbericht" subtitle={`${suffix ? `${vehicleLabel(data.vehicle)} · ` : ''}Stand ${fmtDate(today())}`}>
        <button className="btn btn-primary no-print" onClick={() => window.print()}><Printer size={16} /> Drucken / Als PDF speichern</button>
      </PageHeader>
      <label className="no-print mb-4 flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
        <input type="checkbox" className="size-4 shrink-0 accent-(--accent)" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} />
        Kennzeichen und FIN mit ausgeben
      </label>
      {sheets(data, { sensitive, valuation: false }).filter((s) => s.rows.length).map((s) => (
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
