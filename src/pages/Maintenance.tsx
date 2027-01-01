import { useState, type ReactNode } from 'react'
import { Attachments } from '../components/Attachments'
import { Crud } from '../components/Crud'
import { SlideSwitch } from '../components/motion'
import { useInvoiceImport } from '../components/InvoiceImport'
import { Details, PageHeader, Stat, Tabs } from '../components/ui'
import { maintenanceFields } from '../features/fields'
import { useData, useTaskStates } from '../hooks/useData'
import { average, oilChanges, oilIntervals } from '../lib/calc/oil'
import { fmtDate, fmtEur, fmtKm, fmtNum, NA, today } from '../lib/format'
import type { MaintenanceEntry } from '../types'
import { dueKmText, dueText } from './taskText'

const newestFirst = (a: MaintenanceEntry, b: MaintenanceEntry) => (b.km ?? -1) - (a.km ?? -1) || (b.date ?? '').localeCompare(a.date ?? '')

/** Die Knöpfe über der Liste landen oben im Seitenkopf. */
type Toolbar = { actions: ReactNode; toolbarTarget: HTMLElement | null }

function EntryList({ items, category, ...toolbar }: { items: MaintenanceEntry[]; category?: MaintenanceEntry['category'] } & Toolbar) {
  const { vehicle } = useData()
  return (
    <Crud
      table="maintenance"
      {...toolbar}
      items={[...items].sort(newestFirst)}
      fields={maintenanceFields}
      noun={category ?? 'Wartung'}
      template={() => ({ date: today(), km: vehicle.currentKm, category, title: category ?? '' })}
      title={(e) => e.title}
      empty="Noch keine Einträge."
      render={(e) => (
        <>
          <p className="text-sm text-muted">{e.category} · {fmtDate(e.date)} · {e.kmApprox && 'ca. '}{fmtKm(e.km)}</p>
          <Details
            items={[
              ['Kosten', fmtEur(e.cost)],
              ['Werkstatt', e.workshop ?? NA],
              ...(e.category === 'Ölwechsel'
                ? ([
                    ['Ölmarke', e.oilBrand ?? NA],
                    ['Spezifikation', e.oilSpec ?? NA],
                    ['Herstellerfreigabe', e.oilApproval ?? NA],
                    ['Ölmenge', e.oilAmount === undefined ? NA : `${fmtNum(e.oilAmount)} l`],
                    ['Ölfilter', e.oilFilter ?? NA],
                  ] as [string, string][])
                : []),
              ['Teile / Material', e.parts ?? NA],
              ...(e.notes ? ([['Notizen', e.notes]] as [string, string][]) : []),
            ]}
          />
          <Attachments table="maintenance" id={e.id} title={e.title} date={e.date} />
        </>
      )}
    />
  )
}

function OilPanel(toolbar: Toolbar) {
  const { maintenance } = useData()
  const oil = useTaskStates().find((s) => s.task.linkOil)
  const intervals = oilIntervals(maintenance)
  const avg = average(intervals.map((i) => i.km))
  const max = Math.max(1, ...intervals.map((i) => i.km))
  const next = (oil && dueKmText(oil)) ?? 'offen'
  return (
    <>
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Stat label="Nächster Ölwechsel" value={next} hint={oil ? dueText(oil) : undefined} />
        <Stat label="Spätestens am" value={oil?.latestDate ? fmtDate(oil.latestDate) : 'offen'} hint={oil?.forecast ? `Kilometerprognose: ca. ${fmtDate(oil.forecast)}` : 'Für die Prognose Jahresfahrleistung eintragen'} />
        <Stat label="Ø Wechselintervall" value={avg === undefined ? '–' : fmtKm(Math.round(avg))} hint={`${oilChanges(maintenance).length} Ölwechsel erfasst`} />
      </div>
      {intervals.length > 0 && (
        <section className="card mb-4">
          <h2 className="mb-3 font-semibold">Tatsächliche Intervalle</h2>
          {intervals.map((i) => (
            <div key={i.to.id} className="mb-3 text-sm">
              <div className="flex justify-between gap-2"><span>{fmtKm(i.from.km)} → {fmtKm(i.to.km)}</span><strong>{i.approx && 'ca. '}{fmtKm(i.km)}</strong></div>
              <div className="mt-1 h-2 rounded-full bg-raised"><div className="bar-grow h-2 rounded-full bg-accent" style={{ width: `${(i.km / max) * 100}%` }} /></div>
            </div>
          ))}
        </section>
      )}
      <EntryList items={oilChanges(maintenance)} category="Ölwechsel" {...toolbar} />
    </>
  )
}

export function Maintenance() {
  const { maintenance } = useData()
  const [tab, setTab] = useState<'Historie' | 'Ölwechsel'>('Historie')
  // Der Zustand liegt hier, damit ein Reiterwechsel das Einlesen nicht abbricht.
  const invoice = useInvoiceImport()
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  const toolbar = { actions: invoice.button, toolbarTarget: slot }
  return (
    <>
      <PageHeader title="Wartungshistorie" subtitle="Sortiert nach Kilometerstand, neueste zuerst">
        <div ref={setSlot} className="w-full sm:w-auto" />
      </PageHeader>
      <Tabs tabs={['Historie', 'Ölwechsel'] as const} value={tab} onChange={setTab} />
      <SlideSwitch index={tab === 'Historie' ? 0 : 1}>
        {tab === 'Historie' ? <EntryList items={maintenance} {...toolbar} /> : <OilPanel {...toolbar} />}
      </SlideSwitch>
      {invoice.dialog}
    </>
  )
}
