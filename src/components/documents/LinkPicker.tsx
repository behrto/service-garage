import { useState } from 'react'
import type { Target } from '../../lib/calc/documents'
import { linkDocument, unlinkDocument } from '../../lib/repo'
import type { Attachment } from '../../types'
import { Modal } from '../ui'

const LIMIT = 100

/** Durchsuchbare Auswahl; jede Änderung wird sofort gespeichert. */
export function LinkPicker({ doc, targets, onClose }: { doc: Attachment; targets: Target[]; onClose: () => void }) {
  const [query, setQuery] = useState('')
  // Beim Öffnen Verknüpftes steht oben und springt beim Anhaken nicht um.
  const [initial] = useState(() => new Set(doc.links.map((l) => `${l.table}:${l.id}`)))
  const linked = new Set(doc.links.map((l) => `${l.table}:${l.id}`))
  const words = query.toLocaleLowerCase('de-DE').split(/\s+/).filter(Boolean)
  const found = targets
    .filter((t) => words.every((w) => t.label.toLocaleLowerCase('de-DE').includes(w)))
    .sort((a, b) => Number(initial.has(`${b.table}:${b.id}`)) - Number(initial.has(`${a.table}:${a.id}`)))

  async function toggle(t: Target, on: boolean) {
    try {
      await (on ? linkDocument : unlinkDocument)(doc.id, { table: t.table, id: t.id })
    } catch (err) {
      window.alert((err as Error).message)
    }
  }

  return (
    <Modal title="Mit Einträgen verknüpfen" onClose={onClose}>
      <p className="mb-2 break-all text-sm text-muted">{doc.name}</p>
      <input type="search" className="input mb-2" placeholder="Einträge durchsuchen …" aria-label="Einträge durchsuchen" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="max-h-[45dvh] overflow-y-auto">
        {found.slice(0, LIMIT).map((t) => (
          <li key={`${t.table}:${t.id}`}>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 shrink-0 accent-(--accent)" checked={linked.has(`${t.table}:${t.id}`)} onChange={(e) => void toggle(t, e.target.checked)} />
              <span className="min-w-0 break-words">{t.label}</span>
            </label>
          </li>
        ))}
      </ul>
      {!found.length && <p className="text-sm text-muted">Keine Treffer.</p>}
      {found.length > LIMIT && <p className="mt-2 text-xs text-muted">{found.length - LIMIT} weitere Einträge. Bitte die Suche eingrenzen.</p>}
      <div className="mt-3 flex justify-end"><button type="button" className="btn btn-primary" onClick={onClose}>Fertig</button></div>
    </Modal>
  )
}
