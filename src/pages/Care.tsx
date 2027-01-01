import { Attachments } from '../components/Attachments'
import { Crud } from '../components/Crud'
import { Details, PageHeader } from '../components/ui'
import { CARE_TYPES, careFields } from '../features/fields'
import { useData } from '../hooks/useData'
import { fmtDate, fmtEur, fmtKm, NA, today } from '../lib/format'

export function Care() {
  const { care, vehicle } = useData()
  const sorted = [...care].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <>
      <PageHeader title="Fahrzeugpflege" />
      <section className="card mb-4">
        <h2 className="mb-3 font-semibold">Zuletzt gepflegt</h2>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3 lg:grid-cols-5">
          {CARE_TYPES.map((t) => {
            const last = sorted.find((c) => c.type === t)
            return (
              <div key={t} className="rounded-lg border border-line bg-bg p-3">
                <div className="font-medium break-words">{t}</div>
                <div className="text-xs text-muted">{last ? fmtDate(last.date) : NA}</div>
              </div>
            )
          })}
        </div>
      </section>
      <Crud
        table="care"
        items={sorted}
        fields={careFields}
        noun="Pflege"
        template={() => ({ date: today(), km: vehicle.currentKm })}
        title={(c) => c.type}
        empty="Noch keine Pflege erfasst."
        render={(c) => (
          <>
            <p className="text-sm text-muted">{fmtDate(c.date)} · {fmtKm(c.km)}</p>
            <Details items={[['Produkte', c.products ?? NA], ['Kosten', fmtEur(c.cost)], ['Notizen', c.notes ?? '–']]} />
            <Attachments compact table="care" id={c.id} title={c.type} date={c.date} />
          </>
        )}
      />
    </>
  )
}
