import { ImagePlus, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../lib/db'
import { photoToJpeg } from '../lib/invoice/read'
import { createDocument, deleteDocument, unlinkDocument, updateDocument } from '../lib/repo'
import { PHOTO_STAGES, type Attachment, type PhotoStage } from '../types'
import { Modal } from './ui'

const stageOf = (value: string) => (value || undefined) as PhotoStage | undefined

/** Jedes Bild wird einzeln geladen. */
export function Photo({ id, alt, className }: { id: string; alt: string; className: string }) {
  const file = useLiveQuery(async () => (await db.files.get(id)) ?? null, [id])
  if (file === null) return <span className="block p-3 text-xs text-muted">Bildinhalt fehlt.</span>
  return file ? <img src={file.dataUrl} alt={alt} className={className} /> : <span className={`block bg-raised ${className}`} />
}

/** Fotos eines Eintrags, wahlweise als Vorher oder Nachher markiert. */
export function Gallery({ entryId }: { entryId: string }) {
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState<PhotoStage>()
  const [shown, setShown] = useState<Attachment>()
  const photos = (useLiveQuery(() => db.attachments.where('linkIds').equals(entryId).toArray(), [entryId]) ?? [])
    .filter((f) => f.kind === 'photo' && f.links.some((l) => l.table === 'modifications' && l.id === entryId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const compare = PHOTO_STAGES.map((s) => [s, photos.filter((p) => p.stage === s)] as const)

  async function add(list: FileList) {
    setBusy(true)
    for (const file of list) {
      try {
        await createDocument({ ...(await photoToJpeg(file)), kind: 'photo', stage, links: [{ table: 'modifications', id: entryId }] })
      } catch (err) {
        window.alert(`„${file.name}“ konnte nicht gespeichert werden: ${(err as Error)?.message ?? err}`)
      }
    }
    setBusy(false)
  }

  const image = (p: Attachment, label: string) => (
    <button type="button" className="block w-full cursor-pointer overflow-hidden rounded-lg border border-line" onClick={() => setShown(p)}>
      <Photo id={p.id} alt={label} className="aspect-4/3 w-full object-cover" />
    </button>
  )

  /** Nur hier verknüpft: endgültig löschen. Sonst bleibt das Foto an den anderen Einträgen. */
  function discard(p: Attachment) {
    if (p.links.length > 1) {
      if (window.confirm(`Foto „${p.name}“ von diesem Umbau lösen?\n\nEs ist noch woanders verknüpft und bleibt unter „Dokumente“ erhalten.`)) void unlinkDocument(p.id, { table: 'modifications', id: entryId })
    } else if (window.confirm(`Foto „${p.name}“ endgültig löschen?`)) void deleteDocument(p.id)
  }

  /** Jedes Foto erscheint genau einmal, samt Zuordnung und Löschen. */
  const tile = (p: Attachment) => (
    <li key={p.id} className="min-w-0 space-y-1">
      {image(p, p.stage ? `${p.stage}: ${p.name}` : p.name)}
      <div className="no-print flex gap-1">
        <select className="input" aria-label={`Zuordnung für ${p.name}`} value={p.stage ?? ''} onChange={(e) => void updateDocument(p.id, { stage: stageOf(e.target.value) })}>
          <option value="">Galerie</option>
          {PHOTO_STAGES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="btn btn-icon shrink-0" aria-label={`${p.name} löschen`} title="Foto löschen" onClick={() => discard(p)}><Trash2 size={15} /></button>
      </div>
    </li>
  )
  const rest = photos.filter((p) => !p.stage)

  return (
    <div className="mt-3 border-t border-line pt-3">
      <h4 className="mb-2 text-sm font-semibold">Fotos</h4>
      {compare.some(([, list]) => list.length) && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          {compare.map(([name, list]) => (
            <section key={name} className="min-w-0">
              <h5 className="mb-1 text-xs font-medium text-muted">{name}</h5>
              <ul className="space-y-2">{list.map(tile)}</ul>
              {!list.length && <p className="text-xs text-muted">Noch kein Foto.</p>}
            </section>
          ))}
        </div>
      )}
      {rest.length > 0 && <ul className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{rest.map(tile)}</ul>}
      <div className="no-print flex flex-wrap items-center gap-2">
        <select className="input max-w-44" aria-label="Neue Fotos zuordnen" value={stage ?? ''} onChange={(e) => setStage(stageOf(e.target.value))}>
          <option value="">Galerie</option>
          {PHOTO_STAGES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <label className={`btn text-xs ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          <ImagePlus size={14} /> {busy ? 'Speichere …' : 'Fotos hinzufügen'}
          <input type="file" multiple className="sr-only" disabled={busy} accept="image/*,.heic,.heif" onChange={async (e) => { const input = e.currentTarget; if (input.files) await add(input.files); input.value = '' }} />
        </label>
      </div>
      {shown && (
        <Modal title={shown.name} onClose={() => setShown(undefined)}>
          <Photo id={shown.id} alt={shown.name} className="w-full rounded-lg" />
        </Modal>
      )}
    </div>
  )
}
