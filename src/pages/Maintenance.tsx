import { Download, Paperclip, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ReactNode } from 'react'
import { Crud } from '../components/Crud'
import { SlideSwitch } from '../components/motion'
import { useInvoiceImport } from '../components/InvoiceImport'
import { Details, PageHeader, Stat, Tabs } from '../components/ui'
import { maintenanceFields } from '../features/fields'
import { useData, useTaskStates } from '../hooks/useData'
import { average, oilChanges, oilIntervals } from '../lib/calc/oil'
import { db } from '../lib/db'
import { isLoadError } from '../lib/staleApp'
import { scanName } from '../lib/invoice/pdf'
import { photosToPdf } from '../lib/invoice/read'
import { fmtDate, fmtEur, fmtKm, fmtNum, NA, today } from '../lib/format'
import { remove, save } from '../lib/repo'
import type { MaintenanceEntry } from '../types'
import { dueKmText, dueText } from './taskText'

const MAX_FILE = 8 * 1024 * 1024

const readDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })

/** Lädt über eine Blob-Adresse herunter; lange data:-Links sind auf dem iPhone unzuverlässig. */
async function download(name: string, dataUrl: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(await (await fetch(dataUrl)).blob())
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

function Attachments({ entryId, title, date }: { entryId: string; title: string; date?: string }) {
  const [busy, setBusy] = useState(false)
  const files = useLiveQuery(() => db.attachments.where('entryId').equals(entryId).toArray(), [entryId]) ?? []
  async function add(list: FileList) {
    const photos = [...list].filter((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name))
    if (photos.length) {
      setBusy(true)
      try {
        await save('attachments', { entryId, ...(await photosToPdf(photos, scanName(title, date))) })
      } catch (err) {
        if (!isLoadError(err)) window.alert(`Der Scan konnte nicht gespeichert werden: ${(err as Error)?.message ?? err}`)
      } finally {
        setBusy(false)
      }
    }
    for (const file of [...list].filter((f) => !photos.includes(f))) {
      if (file.size > MAX_FILE) {
        window.alert(`„${file.name}“ ist größer als 8 MB.`)
        continue
      }
      try {
        await save('attachments', { entryId, name: file.name, mime: file.type, size: file.size, dataUrl: await readDataUrl(file) })
      } catch (err) {
        window.alert(`Anhang konnte nicht gespeichert werden: ${(err as Error).message}`)
      }
    }
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
      {files.map((f) => (
        <span key={f.id} className="inline-flex items-center gap-1 rounded-lg border border-line bg-raised pl-3 text-xs">
          <a href={f.dataUrl} download={f.name} onClick={(e) => { e.preventDefault(); void download(f.name, f.dataUrl) }} className="flex items-center gap-1.5 py-1.5 hover:text-accent-text"><Download size={13} />{f.name}</a>
          <button className="no-print cursor-pointer p-1.5 text-muted hover:text-red-300" aria-label={`${f.name} entfernen`} onClick={() => window.confirm(`„${f.name}“ entfernen?`) && remove('attachments', f.id)}><X size={13} /></button>
        </span>
      ))}
      <label className={`btn no-print text-xs ${busy ? 'pointer-events-none opacity-50' : ''}`}>
        <Paperclip size={14} /> {busy ? 'Erstelle PDF …' : 'Rechnung / Dokument anhängen'}
        <input type="file" multiple className="sr-only" disabled={busy} accept="image/*,.heic,.heif,application/pdf" onChange={async (e) => { const input = e.currentTarget; if (input.files) await add(input.files); input.value = '' }} />
      </label>
    </div>
  )
}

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
          <Attachments entryId={e.id} title={e.title} date={e.date} />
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
