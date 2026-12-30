/** Liest Text aus Fotos (auch HEIC) und PDFs. Alles passiert im Browser, nichts wird hochgeladen. */
import type { Worker } from 'tesseract.js'

export interface Scan {
  text: string
  files: { name: string; mime: string; size: number; dataUrl: string }[]
}

const MAX_SIDE = 2200
const MAX_PDF = 8 * 1024 * 1024

const readDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

/** Verkleinert Fotos, damit Erkennung und Backup nicht unnötig groß werden. */
async function toJpeg(file: File): Promise<{ canvas: HTMLCanvasElement; blob: Blob }> {
  let source: Blob = file
  if (/\.hei[cf]$/i.test(file.name) || /hei[cf]/i.test(file.type)) {
    const { heicTo } = await import('heic-to')
    source = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.9 })
  }
  const bitmap = await createImageBitmap(source)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Bild konnte nicht verarbeitet werden.'))), 'image/jpeg', 0.82))
  return { canvas, blob }
}

async function readPdf(file: File, recognize: (c: HTMLCanvasElement) => Promise<string>) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const pdf = await task.promise
  const pages: string[] = []
  for (let n = 1; n <= Math.min(pdf.numPages, 6); n++) {
    const page = await pdf.getPage(n)
    // Textstücke anhand ihrer Höhe wieder zu Zeilen zusammensetzen.
    const lines = new Map<number, { x: number; s: string }[]>()
    for (const item of (await page.getTextContent()).items) {
      if (!('str' in item) || !item.str.trim()) continue
      const y = Math.round(item.transform[5] / 3)
      lines.set(y, [...(lines.get(y) ?? []), { x: item.transform[4], s: item.str }])
    }
    let text = [...lines].sort((a, b) => b[0] - a[0]).map(([, l]) => l.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ')).join('\n')
    // Eingescannte Seiten haben keinen Text und brauchen die Texterkennung.
    if (text.length < 30) {
      const viewport = page.getViewport({ scale: 2.5 })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvas, viewport }).promise
      text = await recognize(canvas)
    }
    pages.push(text)
  }
  await task.destroy()
  return pages.join('\n')
}

export async function scanFiles(list: File[], progress: (message: string) => void): Promise<Scan> {
  let worker: Worker | undefined
  const recognize = async (canvas: HTMLCanvasElement) => {
    if (!worker) {
      const { createWorker } = await import('tesseract.js')
      const base = new URL(`${import.meta.env.BASE_URL}ocr`, location.origin).href
      worker = await createWorker('deu', 1, { workerPath: `${base}/worker.min.js`, corePath: base, langPath: base })
    }
    return (await worker.recognize(canvas)).data.text
  }
  const scan: Scan = { text: '', files: [] }
  try {
    for (const [i, file] of list.entries()) {
      progress(`Lese Datei ${i + 1} von ${list.length} …`)
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        if (file.size > MAX_PDF) throw new Error(`„${file.name}“ ist größer als 8 MB.`)
        scan.text += `${await readPdf(file, recognize)}\n`
        scan.files.push({ name: file.name, mime: 'application/pdf', size: file.size, dataUrl: await readDataUrl(file) })
      } else {
        const { canvas, blob } = await toJpeg(file)
        scan.text += `${await recognize(canvas)}\n`
        scan.files.push({ name: file.name.replace(/\.\w+$/, '.jpg'), mime: 'image/jpeg', size: blob.size, dataUrl: await readDataUrl(blob) })
      }
    }
  } finally {
    await worker?.terminate()
  }
  return scan
}
