import { ImagePlus, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../lib/db'
import { photoToJpeg } from '../lib/invoice/read'
import { remove, save } from '../lib/repo'
import { PHOTO_STAGES, type Attachment, type PhotoStage } from '../types'
import { Modal } from './ui'

const stageOf = (value: string) => (value || undefined) as PhotoStage | undefined

/** Fotos eines Eintrags, wahlweise als Vorher oder Nachher markiert. */
export function Gallery({ entryId }: { entryId: string }) {
  const [busy, setBusy] = useState(false)
  const [stage, setStage] = useState<PhotoStage>()
  const [shown, setShown] = useState<Attachment>()
  const photos = (useLiveQuery(() => db.attachments.where('entryId').equals(entryId).toArray(), [entryId]) ?? [])
    .filter((f) => f.kind === 'photo')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const compare = PHOTO_STAGES.map((s) => [s, photos.filter((p) => p.stage === s)] as const)

  async function add(list: FileList) {
    setBusy(true)
    for (const file of list) {
      try {
        await save('attachments', { entryId, ...(await photoToJpeg(file)), kind: 'photo' as const, stage })
      } catch (err) {
        window.alert(`„${file.name}“ konnte nicht gespeichert werden: ${(err as Error)?.message ?? err}`)
      }
    }
    setBusy(false)
  }

  const image = (p: Attachment, label: string) => (
    <button type="button" className="block w-full cursor-pointer overflow-hidden rounded-lg border border-line" onClick={() => setShown(p)}>
      <img src={p.dataUrl} alt={label} className="aspect-4/3 w-full object-cover" />
    </button>
  )

  /** Jedes Foto erscheint genau einmal, samt Zuordnung und Löschen. */
  const tile = (p: Attachment) => (
    <li key={p.id} className="min-w-0 space-y-1">
      {image(p, p.stage ? `${p.stage}: ${p.name}` : p.name)}
      <div className="no-print flex gap-1">
        <select className="input" aria-label={`Zuordnung für ${p.name}`} value={p.stage ?? ''} onChange={(e) => void save('attachments', { ...p, stage: stageOf(e.target.value) })}>
          <option value="">Galerie</option>
          {PHOTO_STAGES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <button className="btn btn-icon shrink-0" aria-label={`${p.name} löschen`} title="Foto löschen" onClick={() => window.confirm(`Foto „${p.name}“ löschen?`) && void remove('attachments', p.id)}><Trash2 size={15} /></button>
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
          <img src={shown.dataUrl} alt={shown.name} className="w-full rounded-lg" />
        </Modal>
      )}
    </div>
  )
}
