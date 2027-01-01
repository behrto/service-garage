import { ChevronRight, Download, Paperclip, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../lib/db'
import { downloadDocument } from '../lib/documentFiles'
import { unlinkDocument } from '../lib/repo'
import { countImages, uploadFiles } from '../lib/upload'
import type { Attachment, LinkTable } from '../types'

/** Dateien eines Datensatzes. `compact` klappt den Bereich zu, damit Karten klein bleiben. */
export function Attachments({ table, id, title, date, compact }: { table: LinkTable; id: string; title: string; date?: string; compact?: boolean }) {
  const [busy, setBusy] = useState('')
  const files = (useLiveQuery(() => db.attachments.where('linkIds').equals(id).toArray(), [id]) ?? [])
    .filter((f) => f.links.some((l) => l.table === table && l.id === id))
    // Fotos eines Umbaus stehen schon in der Galerie.
    .filter((f) => !(table === 'modifications' && f.kind === 'photo'))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  async function add(list: File[]) {
    setBusy('Speichere …')
    try {
      const { errors } = await uploadFiles(list, { combine: countImages(list) > 0, links: [{ table, id }], title, date }, setBusy)
      if (errors.length) window.alert(`Nicht gespeichert:\n\n${errors.join('\n')}`)
    } finally {
      setBusy('')
    }
  }

  const unlink = (f: Attachment) => {
    if (window.confirm(`„${f.name}“ von diesem Eintrag lösen?\n\nDie Datei bleibt unter „Dokumente“ erhalten.`)) void unlinkDocument(f.id, { table, id })
  }

  const content = (
    <div className="flex flex-wrap items-center gap-2">
      {files.map((f) => (
        <span key={f.id} className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-line bg-raised pl-3 text-xs">
          <button type="button" className="flex min-w-0 cursor-pointer items-center gap-1.5 py-1.5 text-left hover:text-accent-text" onClick={() => void downloadDocument(f)}>
            <Download size={13} className="shrink-0" /><span className="min-w-0 break-all">{f.name}</span>
          </button>
          <button type="button" className="no-print cursor-pointer p-1.5 text-muted hover:text-red-300" aria-label={`${f.name} vom Eintrag lösen`} title="Vom Eintrag lösen" onClick={() => unlink(f)}><X size={13} /></button>
        </span>
      ))}
      <label className={`btn no-print text-xs ${busy ? 'pointer-events-none opacity-50' : ''}`}>
        <Paperclip size={14} /> {busy || 'Rechnung / Dokument anhängen'}
        <input type="file" multiple className="sr-only" disabled={Boolean(busy)} accept="image/*,.heic,.heif,application/pdf" onChange={async (e) => { const input = e.currentTarget; const list = [...(input.files ?? [])]; input.value = ''; if (list.length) await add(list) }} />
      </label>
    </div>
  )

  if (!compact) return <div className="mt-3 border-t border-line pt-3">{content}</div>
  return (
    <details className="group mt-3 border-t border-line pt-2">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium text-muted sm:min-h-8 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={16} className="transition-transform group-open:rotate-90" /> Dateien ({files.length})
      </summary>
      <div className="pt-2">{content}</div>
    </details>
  )
}
