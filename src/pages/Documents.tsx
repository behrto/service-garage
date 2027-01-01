import { Camera, ChevronRight, Download, Eye, FileArchive, Link2, Pencil, ScanText, Trash2, Upload, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { LinkPicker } from '../components/documents/LinkPicker'
import { OcrReview, readValues } from '../components/documents/OcrReview'
import { Preview } from '../components/documents/Preview'
import { Storage } from '../components/documents/Storage'
import { EntityForm } from '../components/EntityForm'
import { Details, Empty, Modal, PageHeader } from '../components/ui'
import { documentFields } from '../features/fields'
import { useData } from '../hooks/useData'
import { describeDoc, DOC_SORTS, docType, filterDocs, LARGE_FILE, linkTargets, validity, type DocSort, type DocView, type Proposal } from '../lib/calc/documents'
import { useEditingLock } from '../lib/editing'
import { downloadDocument, downloadZip } from '../lib/documentFiles'
import { fileSuffix } from '../lib/export'
import { fmtSize } from '../lib/files'
import { fmtDate, fmtEur, fmtKm, NA, today } from '../lib/format'
import { deleteDocument, unlinkDocument, updateDocument } from '../lib/repo'
import { loadAwaiting } from '../lib/sync/status'
import { countImages, uploadFiles } from '../lib/upload'
import { DOC_CATEGORIES, type DocMeta } from '../types'

const ACCEPT = 'application/pdf,image/jpeg,image/png,.heic,.heif,.pdf'
const badge = 'rounded-full border px-2 py-0.5 text-xs font-medium'
const warn = `${badge} border-amber-400/50 bg-amber-500/15 text-amber-300`

function useUpload() {
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState<{ saved: number; errors: string[] }>()
  const [waiting, setWaiting] = useState<File[]>()

  useEditingLock(Boolean(busy || waiting))

  async function run(files: File[], combine: boolean) {
    setWaiting(undefined)
    setBusy('Prüfe …')
    setResult(undefined)
    try {
      setResult(await uploadFiles(files, { combine }, setBusy))
    } catch (err) {
      setResult({ saved: 0, errors: [(err as Error).message] })
    } finally {
      setBusy('')
    }
  }
  const add = (list: FileList | null) => {
    const files = [...(list ?? [])]
    if (!files.length || busy) return
    if (countImages(files) > 1) setWaiting(files)
    else void run(files, false)
  }
  return { busy, result, waiting, add, run, cancel: () => setWaiting(undefined), dismiss: () => setResult(undefined) }
}

export default function Documents() {
  const data = useData()
  const { settings } = data
  // Das Fahrzeugbild gehört zur Garage und steht nicht zusätzlich in der Liste.
  const attachments = (data.attachments ?? []).filter((a) => a.kind !== 'vehicle')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [type, setType] = useState('')
  const [linked, setLinked] = useState<'' | 'ja' | 'nein'>('')
  const [expiry, setExpiry] = useState('')
  const [sort, setSort] = useState<DocSort>('Neueste zuerst')
  const [open, setOpen] = useState<string[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const [dialog, setDialog] = useState<{ kind: 'preview' | 'edit' | 'link'; id: string }>()
  const [review, setReview] = useState<{ id: string; found: Proposal[] }>()
  const [reading, setReading] = useState<{ id: string; message: string }>()
  const [zipping, setZipping] = useState(false)
  const upload = useUpload()

  const targets = linkTargets(data)
  const awaiting = useLiveQuery(loadAwaiting) ?? []
  const views = attachments.map((a) => describeDoc(a, targets))
  const shown = filterDocs(views, { query, category, type, linked, expiry, sort }, today(), settings.soonDays)
  const current = views.find((v) => v.doc.id === dialog?.id)
  const chosen = attachments.filter((a) => selected.includes(a.id))

  async function zip(docs: typeof attachments) {
    setZipping(true)
    try {
      const skipped = await downloadZip(docs, fileSuffix(data))
      if (skipped.length) window.alert(`Ohne Inhalt und deshalb nicht im ZIP:\n\n${skipped.join('\n')}`)
    } catch (err) {
      window.alert(`ZIP konnte nicht erstellt werden: ${(err as Error).message}`)
    } finally {
      setZipping(false)
    }
  }

  async function ocr(v: DocView) {
    const id = v.doc.id
    setReading({ id, message: 'Lese …' })
    const found = await readValues(v.doc, (message) => setReading({ id, message }))
    setReading(undefined)
    if (found) setReview({ id, found })
  }

  function destroy(v: DocView) {
    const links = v.links.length ? `\n\nVerknüpft mit:\n${v.links.map((l) => `• ${l.label}`).join('\n')}` : '\n\nDas Dokument ist mit keinem Eintrag verknüpft.'
    if (!window.confirm(`„${v.title}“ (${v.doc.name}) endgültig löschen?\n\nDie Datei wird unwiderruflich entfernt.${links}`)) return
    setSelected((old) => old.filter((x) => x !== v.doc.id))
    void deleteDocument(v.doc.id)
  }

  const select = (value: string, set: (v: string) => void, label: string, all: string, options: readonly (string | [string, string])[]) => (
    <select className="input" aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">{all}</option>
      {options.map((o) => { const [v, l] = typeof o === 'string' ? [o, o] : o; return <option key={v} value={v}>{l}</option> })}
    </select>
  )

  return (
    <div
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false) }}
      onDrop={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(false); upload.add(e.dataTransfer.files) } }}
    >
      <PageHeader title="Dokumente" subtitle={`${attachments.length} ${attachments.length === 1 ? 'Dokument' : 'Dokumente'} · nur in diesem Browser gespeichert`} />

      <section className={`card no-print mb-4 ${dragging ? 'border-accent' : ''}`}>
        <div className="grid gap-2 sm:flex sm:items-center">
          <label className={`btn btn-primary ${upload.busy ? 'pointer-events-none opacity-50' : ''}`}>
            <Upload size={16} /> {upload.busy || 'Dateien hinzufügen'}
            <input type="file" multiple className="sr-only" accept={ACCEPT} disabled={Boolean(upload.busy)} onChange={(e) => { upload.add(e.currentTarget.files); e.currentTarget.value = '' }} />
          </label>
          <label className={`btn hidden pointer-coarse:inline-flex ${upload.busy ? 'pointer-events-none opacity-50' : ''}`}>
            <Camera size={16} /> Foto aufnehmen
            <input type="file" className="sr-only" accept="image/*" capture="environment" disabled={Boolean(upload.busy)} onChange={(e) => { upload.add(e.currentTarget.files); e.currentTarget.value = '' }} />
          </label>
          <p className="text-sm text-muted">PDF (bis 8 MB), JPG, PNG, HEIC<span className="pointer-coarse:hidden"> · auch per Ziehen und Ablegen</span></p>
        </div>
        {upload.result && (
          <div role="status" className="mt-3 flex items-start justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p>{upload.result.saved} {upload.result.saved === 1 ? 'Dokument' : 'Dokumente'} gespeichert.</p>
              {upload.result.errors.map((e, i) => <p key={i} className="break-words text-red-300">{e}</p>)}
            </div>
            <button type="button" className="btn btn-icon shrink-0" aria-label="Meldung schließen" onClick={upload.dismiss}><X size={14} /></button>
          </div>
        )}
      </section>

      <div className="no-print mb-3 grid grid-cols-2 gap-2 lg:grid-cols-6">
        <input type="search" className="input col-span-2 lg:col-span-1" placeholder="Suchen …" aria-label="Dokumente durchsuchen" value={query} onChange={(e) => setQuery(e.target.value)} />
        {select(category, setCategory, 'Kategorie filtern', 'Alle Kategorien', DOC_CATEGORIES)}
        {select(type, setType, 'Typ filtern', 'Alle Typen', ['PDF', 'Bild'])}
        {select(linked, (v) => setLinked(v as typeof linked), 'Verknüpfung filtern', 'Jede Verknüpfung', [['ja', 'Verknüpft'], ['nein', 'Nicht verknüpft']])}
        {select(expiry, setExpiry, 'Gültigkeit filtern', 'Jede Gültigkeit', ['Läuft bald ab', 'Abgelaufen'])}
        <select className="input col-span-2 lg:col-span-1" aria-label="Sortierung" value={sort} onChange={(e) => setSort(e.target.value as DocSort)}>
          {DOC_SORTS.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      {attachments.length > 0 && (
        <div className="no-print mb-3 flex flex-wrap items-center gap-2">
          <button type="button" className="btn" disabled={zipping} onClick={() => void zip(attachments)}><FileArchive size={16} /> ZIP: alle ({attachments.length})</button>
          <button type="button" className="btn" disabled={zipping || !chosen.length} onClick={() => void zip(chosen)}><FileArchive size={16} /> ZIP: Auswahl ({chosen.length})</button>
          {chosen.length > 0 && <button type="button" className="btn" onClick={() => setSelected([])}>Auswahl aufheben</button>}
        </div>
      )}

      {!shown.length && <Empty>{attachments.length ? 'Keine Treffer für diese Filter.' : 'Noch keine Dokumente. Lade Rechnungen, Gutachten oder Fahrzeugunterlagen hoch.'}</Empty>}
      <ul className="space-y-3">
        {shown.map((v) => {
          const d = v.doc
          const expanded = open.includes(d.id)
          const state = validity(d.validUntil, today(), settings.soonDays)
          return (
            <li key={d.id} className="card">
              <div className="flex items-start gap-2">
                <label className="-m-2 flex shrink-0 cursor-pointer p-2.5">
                  <input type="checkbox" className="size-4 accent-(--accent)" aria-label={`${v.title} für ZIP auswählen`} checked={selected.includes(d.id)}
                    onChange={(e) => setSelected((old) => (e.target.checked ? [...old, d.id] : old.filter((x) => x !== d.id)))} />
                </label>
                <div className="min-w-0 flex-1">
                  <h2 className="break-words font-semibold">
                    <button type="button" className="flex max-w-full cursor-pointer items-start gap-1.5 text-left" aria-expanded={expanded}
                      onClick={() => setOpen((ids) => (expanded ? ids.filter((x) => x !== d.id) : [...ids, d.id]))}>
                      <ChevronRight size={16} className={`mt-1 shrink-0 transition-transform ${expanded ? 'rotate-90' : ''}`} />
                      <span className="min-w-0 break-words">{v.title}</span>
                    </button>
                  </h2>
                  <p className="mt-1 text-sm text-muted">{[v.category, v.date && fmtDate(v.date), docType(d.mime), fmtSize(d.size)].filter(Boolean).join(' · ')}</p>
                  <div className="mt-1 flex flex-wrap gap-1 empty:hidden">
                    {state && <span className={state === 'Abgelaufen' ? `${badge} border-red-400/50 bg-red-500/15 text-red-300` : warn}>{state === 'Abgelaufen' ? 'Abgelaufen am' : 'Läuft ab am'} {fmtDate(d.validUntil)}</span>}
                    {d.size > LARGE_FILE && <span className={warn}>Große Datei</span>}
                    {awaiting.includes(d.id) && <span className={warn}>Inhalt wird noch geladen</span>}
                    {!v.links.length && <span className={`${badge} border-line bg-raised text-muted`}>Nicht verknüpft</span>}
                  </div>
                </div>
                <button type="button" className="btn btn-icon no-print shrink-0" aria-label={`Vorschau: ${v.title}`} title="Vorschau" onClick={() => setDialog({ kind: 'preview', id: d.id })}><Eye size={16} /></button>
              </div>
              {expanded && (
                <>
                  <Details items={[
                    ['Aussteller', d.issuer ?? NA],
                    ['Dokumentdatum', fmtDate(v.date)],
                    ['Gültig bis', d.validUntil ? fmtDate(d.validUntil) : '–'],
                    ['Rechnungsnummer', d.invoiceNumber ?? '–'],
                    ['Betrag (nur Info)', d.amount === undefined ? '–' : fmtEur(d.amount)],
                    ['Kilometerstand', d.km === undefined ? '–' : fmtKm(d.km)],
                    ['Schlagwörter', d.tags ?? '–'],
                    ['Hochgeladen am', fmtDate(today(new Date(d.createdAt)))],
                    ['Dateiname', d.name],
                    ['Größe', fmtSize(d.size)],
                    ['Typ', d.mime || NA],
                    ...(d.stage ? ([['Foto', d.stage]] as [string, string][]) : []),
                  ]} />
                  {d.notes && <p className="mt-2 whitespace-pre-line text-sm text-muted">{d.notes}</p>}
                  {d.amount !== undefined && <p className="mt-2 text-xs text-muted">Der Betrag dient nur zur Information und zählt nicht zu den Kosten.</p>}
                  <div className="mt-3 border-t border-line pt-3">
                    <h3 className="text-sm font-semibold">Verknüpft mit</h3>
                    {!v.links.length && <p className="text-sm text-muted">Kein Eintrag.</p>}
                    <ul>
                      {v.links.map((l) => (
                        <li key={`${l.table}:${l.id}`} className="flex items-center justify-between gap-2 py-1 text-sm">
                          <span className="min-w-0 break-words">{l.label}</span>
                          <button type="button" className="btn no-print shrink-0 text-xs" aria-label={`Verknüpfung lösen: ${l.label}`}
                            onClick={() => window.confirm(`Verknüpfung mit „${l.label}“ lösen?\n\nDie Datei bleibt erhalten.`) && void unlinkDocument(d.id, { table: l.table, id: l.id })}>Lösen</button>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="no-print mt-3 flex flex-wrap gap-2">
                    <button type="button" className="btn" onClick={() => setDialog({ kind: 'link', id: d.id })}><Link2 size={15} /> Verknüpfen</button>
                    <button type="button" className="btn" onClick={() => setDialog({ kind: 'edit', id: d.id })}><Pencil size={15} /> Bearbeiten</button>
                    <button type="button" className="btn" disabled={Boolean(reading)} onClick={() => void ocr(v)}><ScanText size={15} /> {reading?.id === d.id ? reading.message : 'Angaben auslesen'}</button>
                    <button type="button" className="btn" onClick={() => void downloadDocument(d)}><Download size={15} /> Herunterladen</button>
                    <button type="button" className="btn" onClick={() => destroy(v)}><Trash2 size={15} /> Endgültig löschen</button>
                  </div>
                </>
              )}
            </li>
          )
        })}
      </ul>

      <Storage views={views} />

      {upload.waiting && (
        <Modal title="Mehrere Bilder" onClose={upload.cancel}>
          <p className="mb-3 text-sm text-muted">{countImages(upload.waiting)} Bilder ausgewählt. Wie sollen sie gespeichert werden? Das gemeinsame PDF wird wie ein Scan aufbereitet; bei einzelnen Dateien bleiben die Originale unverändert.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn" onClick={() => void upload.run(upload.waiting!, false)}>Einzelne Dateien</button>
            <button type="button" className="btn btn-primary" onClick={() => void upload.run(upload.waiting!, true)}>Ein gemeinsames PDF</button>
          </div>
        </Modal>
      )}
      {current && dialog?.kind === 'preview' && <Preview doc={current.doc} title={current.title} onClose={() => setDialog(undefined)} />}
      {current && dialog?.kind === 'link' && <LinkPicker doc={current.doc} targets={[...targets.values()].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))} onClose={() => setDialog(undefined)} />}
      {current && dialog?.kind === 'edit' && (
        <Modal title="Dokument bearbeiten" onClose={() => setDialog(undefined)}>
          <p className="mb-3 text-sm text-muted">Leere Felder Titel, Kategorie und Datum werden aus dem verknüpften Eintrag angezeigt, sonst aus dem Dateinamen. Aktuell: {[current.title, current.category, current.date && fmtDate(current.date)].filter(Boolean).join(' · ')}</p>
          <EntityForm fields={documentFields} initial={pick(current.doc)}
            onSubmit={async (values) => {
              // Nicht ausgefüllte Felder als leer übergeben, damit sie entfernt werden.
              await updateDocument(current.doc.id, Object.fromEntries(documentFields.map((f) => [f.key, values[f.key]])) as DocMeta)
              setDialog(undefined)
            }} />
        </Modal>
      )}
      {review && <OcrReview id={review.id} found={review.found} onClose={() => setReview(undefined)} />}
    </div>
  )
}

/** Nur die Formularfelder, damit keine übrigen Angaben zurückgeschrieben werden. */
const pick = (doc: DocMeta): DocMeta => Object.fromEntries(documentFields.flatMap((f) => (doc[f.key] === undefined ? [] : [[f.key, doc[f.key]]])))
