import { useEffect, useRef, useState } from 'react'
import { documentBytes } from '../../lib/documentFiles'
import { loadPdfjs, toCanvas } from '../../lib/invoice/read'
import type { Attachment } from '../../types'
import { Modal } from '../ui'

/** Rendert Seiten erst, wenn sie in Sicht kommen, und gibt sie danach wieder frei. */
function PdfPreview({ id }: { id: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [message, setMessage] = useState('Lade Vorschau …')

  useEffect(() => {
    let closed = false
    let cleanup = () => {}
    void (async () => {
      try {
        const pdfjs = await loadPdfjs()
        const task = pdfjs.getDocument({ data: await documentBytes(id) })
        cleanup = () => void task.destroy()
        const pdf = await task.promise
        const first = (await pdf.getPage(1)).getViewport({ scale: 1 })
        if (closed) return
        setMessage(`${pdf.numPages} ${pdf.numPages === 1 ? 'Seite' : 'Seiten'}`)
        const visible = new Set<Element>()
        const render = async (holder: HTMLElement) => {
          const page = await pdf.getPage(Number(holder.dataset.page))
          const base = page.getViewport({ scale: 1 })
          holder.style.aspectRatio = `${base.width} / ${base.height}`
          const viewport = page.getViewport({ scale: (holder.clientWidth / base.width) * Math.min(2, window.devicePixelRatio || 1) })
          const canvas = document.createElement('canvas')
          canvas.width = viewport.width
          canvas.height = viewport.height
          canvas.className = 'w-full'
          await page.render({ canvas, viewport }).promise
          if (!closed && visible.has(holder)) holder.replaceChildren(canvas)
        }
        const observer = new IntersectionObserver((entries) => {
          for (const entry of entries) {
            const holder = entry.target as HTMLElement
            if (!entry.isIntersecting) {
              visible.delete(holder)
              holder.replaceChildren()
            } else if (!visible.has(holder)) {
              visible.add(holder)
              render(holder).catch(() => { if (!closed) holder.textContent = 'Diese Seite lässt sich nicht anzeigen.' })
            }
          }
        }, { root: box.current!.closest('dialog'), rootMargin: '300px' })
        const holders = Array.from({ length: pdf.numPages }, (_, i) => {
          const holder = document.createElement('div')
          holder.dataset.page = String(i + 1)
          holder.style.aspectRatio = `${first.width} / ${first.height}`
          holder.className = 'w-full overflow-hidden rounded-lg bg-white text-sm text-black'
          return holder
        })
        box.current!.replaceChildren(...holders)
        holders.forEach((h) => observer.observe(h))
        cleanup = () => { observer.disconnect(); void task.destroy() }
      } catch (err) {
        if (closed) return
        setMessage((err as Error).name === 'PasswordException'
          ? 'Dieses PDF ist passwortgeschützt. Bitte herunterladen und mit dem Passwort öffnen.'
          : `Keine Vorschau möglich: ${(err as Error).message}`)
      }
    })()
    return () => { closed = true; cleanup() }
  }, [id])

  return (
    <>
      <p className="mb-2 text-sm text-muted">{message}</p>
      <div ref={box} className="space-y-2" />
    </>
  )
}

function ImagePreview({ doc }: { doc: Attachment }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [converted, setConverted] = useState(false)

  useEffect(() => {
    let closed = false
    let made = ''
    void (async () => {
      try {
        let blob = new Blob([await documentBytes(doc.id)], { type: doc.mime })
        // Nur Safari zeigt HEIC selbst an.
        if (converted) {
          const canvas = await toCanvas(Object.assign(blob, { name: doc.name }), 2200)
          blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Umwandlung fehlgeschlagen.'))), 'image/jpeg', 0.85))
        }
        if (closed) return
        made = URL.createObjectURL(blob)
        setUrl(made)
      } catch (err) {
        if (!closed) setError(`Keine Vorschau möglich: ${(err as Error).message}`)
      }
    })()
    return () => { closed = true; if (made) URL.revokeObjectURL(made) }
  }, [doc.id, doc.mime, doc.name, converted])

  if (error) return <p className="text-sm text-muted">{error}</p>
  if (!url) return <p className="text-sm text-muted">Lade Vorschau …</p>
  return <img src={url} alt={doc.name} className="w-full rounded-lg" onError={() => (converted ? setError('Keine Vorschau möglich.') : setConverted(true))} />
}

export function Preview({ doc, title, onClose }: { doc: Attachment; title: string; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      {doc.mime === 'application/pdf' ? <PdfPreview id={doc.id} />
        : doc.mime.startsWith('image/') ? <ImagePreview doc={doc} />
          : <p className="text-sm text-muted">Für diese Dateiart gibt es keine Vorschau.</p>}
    </Modal>
  )
}
