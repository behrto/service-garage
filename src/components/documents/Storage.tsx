import { ChevronRight } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { findOrphans, LARGE_FILE, type DocView } from '../../lib/calc/documents'
import { db } from '../../lib/db'
import { fmtSize } from '../../lib/files'
import { deleteDocument, recoverFile } from '../../lib/repo'
import { loadAwaiting } from '../../lib/sync/status'
import { useData } from '../../hooks/useData'
import { ownerOf } from '../../lib/calc/vehicles'

function useEstimate(trigger: number) {
  const [text, setText] = useState('Wird ermittelt …')
  useEffect(() => {
    const unknown = 'Dieser Browser gibt keine Auskunft über den belegten und verfügbaren Speicher.'
    if (!navigator.storage?.estimate) return setText(unknown)
    navigator.storage.estimate().then(
      ({ usage, quota }) => setText(usage === undefined || quota === undefined ? unknown : `Belegt: ${fmtSize(usage)} von ${fmtSize(quota)} verfügbar (Schätzung des Browsers, ganze Website).`),
      () => setText(unknown),
    )
  }, [trigger])
  return text
}

/** Löscht nur, was ausgewählt und bestätigt wurde. */
function Cleanup({ title, hint, rows }: { title: string; hint: string; rows: { id: string; label: string }[] }) {
  const [chosen, setChosen] = useState<string[]>([])
  const selected = rows.filter((r) => chosen.includes(r.id))
  if (!rows.length) return null

  async function run() {
    const names = selected.slice(0, 10).map((r) => r.label).join('\n') + (selected.length > 10 ? `\n… und ${selected.length - 10} weitere` : '')
    if (!window.confirm(`${selected.length} ${selected.length === 1 ? 'Eintrag' : 'Einträge'} endgültig löschen?\n\n${names}\n\nDas kann nicht rückgängig gemacht werden.`)) return
    for (const r of selected) await deleteDocument(r.id)
    setChosen([])
  }

  return (
    <div>
      <h3 className="font-semibold">{title} ({rows.length})</h3>
      <p className="text-sm text-muted">{hint}</p>
      <ul className="my-2 max-h-52 overflow-y-auto">
        {rows.map((r) => (
          <li key={r.id}>
            <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
              <input type="checkbox" className="size-4 shrink-0 accent-(--accent)" checked={chosen.includes(r.id)} onChange={(e) => setChosen((old) => (e.target.checked ? [...old, r.id] : old.filter((x) => x !== r.id)))} />
              <span className="min-w-0 break-all">{r.label}</span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" disabled={!selected.length} onClick={() => void run()}>Ausgewählte endgültig löschen</button>
    </div>
  )
}

export function Storage({ views }: { views: DocView[] }) {
  const { vehicle } = useData()
  const keys = useLiveQuery(() => db.files.toCollection().primaryKeys())
  const estimate = useEstimate(keys?.length ?? 0)
  // Frisch gelesen, damit Liste und Inhalte aus demselben Stand stammen.
  const orphans = useLiveQuery(() => db.transaction('r', db.attachments, db.files, async () => findOrphans(await db.attachments.toArray(), await db.files.toCollection().primaryKeys())))
  const awaiting = useLiveQuery(loadAwaiting) ?? []
  // Noch nicht geladene Inhalte sind nicht verloren und werden nicht zum Löschen angeboten.
  const empty = (orphans?.withoutContent ?? []).filter((d) => ownerOf(d) === vehicle.id && !awaiting.includes(d.id))
  const total = views.reduce((sum, v) => sum + v.doc.size, 0)
  const large = views.filter((v) => v.doc.size > LARGE_FILE).length
  const row = (v: DocView) => ({ id: v.doc.id, label: `${v.title} · ${v.doc.name} · ${fmtSize(v.doc.size)}` })
  const broken = empty.length + (orphans?.withoutMeta.length ?? 0)

  return (
    <details className="card group mt-6">
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 font-semibold sm:min-h-0 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} className="transition-transform group-open:rotate-90" /> Speicher und Aufräumen
        {broken > 0 && <span className="rounded-full border border-amber-400/50 bg-amber-500/15 px-2.5 py-0.5 text-xs text-amber-300">{broken} unvollständig</span>}
      </summary>
      <div className="mt-3 space-y-4">
        <div className="text-sm">
          <p>{estimate}</p>
          <p className="mt-1 text-muted">Dokumente zusammen: {fmtSize(total)} · {large} {large === 1 ? 'große Datei' : 'große Dateien'} über 3 MB</p>
        </div>
        <Cleanup title="Nicht verknüpfte Dokumente" hint="Diese Dateien hängen an keinem Eintrag. Gelöscht wird nur, was du auswählst." rows={views.filter((v) => !v.links.length && !awaiting.includes(v.doc.id)).map(row)} />
        <Cleanup title="Dokumente ohne Inhalt" hint="Die Angaben sind vorhanden, die Datei selbst fehlt. Ein älteres Backup enthält sie vielleicht noch."
          rows={empty.map((d) => ({ id: d.id, label: d.title || d.name }))} />
        {!!orphans?.withoutMeta.length && (
          <div>
            <h3 className="font-semibold">Inhalte ohne Angaben ({orphans.withoutMeta.length})</h3>
            <p className="mb-2 text-sm text-muted">Diese Dateiinhalte gehören zu keinem Dokument und lassen sich wiederherstellen. Sie sind bis dahin nicht im Backup enthalten.</p>
            <button type="button" className="btn" onClick={async () => {
              try { for (const id of orphans.withoutMeta) await recoverFile(id) } catch (err) { window.alert((err as Error).message) }
            }}>Als Dokumente wiederherstellen</button>
          </div>
        )}
      </div>
    </details>
  )
}
