import { Download, Paperclip, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../lib/db'
import { scanName } from '../lib/invoice/pdf'
import { photosToPdf } from '../lib/invoice/read'
import { remove, save } from '../lib/repo'
import { isLoadError } from '../lib/staleApp'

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

export function Attachments({ entryId, title, date }: { entryId: string; title: string; date?: string }) {
  const [busy, setBusy] = useState(false)
  const files = (useLiveQuery(() => db.attachments.where('entryId').equals(entryId).toArray(), [entryId]) ?? []).filter((f) => f.kind !== 'photo')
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
