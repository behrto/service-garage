/** Liest Text aus Fotos (auch HEIC) und PDFs. Alles passiert im Browser, nichts wird hochgeladen. */
import type { Scheduler } from 'tesseract.js'
import { flattenShadows } from './flatten'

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
  // Safari liest HEIC selbst. Nur sonst wird die (langsame) Umwandlung gebraucht.
  const bitmap = await createImageBitmap(file).catch(async (err) => {
    if (!/\.hei[cf]$/i.test(file.name) && !/hei[cf]/i.test(file.type)) throw err
    const { heicTo } = await import('heic-to')
    return heicTo({ blob: file, type: 'bitmap' })
  })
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
      text = await recognize(prepare(canvas))
    }
    pages.push(text)
  }
  await task.destroy()
  return pages.join('\n')
}

/** Nach dem Speichern des Fotos aufrufen: verändert das Bild nur für die Erkennung. */
function prepare(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')!
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  flattenShadows(image.data, canvas.width, canvas.height)
  context.putImageData(image, 0, 0)
  return canvas
}

export async function scanFiles(list: File[], progress: (message: string) => void): Promise<Scan> {
  // Mehrere Seiten werden gleichzeitig gelesen; auf Handys begrenzt der Arbeitsspeicher die Anzahl.
  const parallel = Math.max(1, Math.min(3, list.length, (navigator.hardwareConcurrency || 2) - 1))
  let starting: Promise<Scheduler> | undefined
  const start = async () => {
    const { createScheduler, createWorker } = await import('tesseract.js')
    const base = new URL(`${import.meta.env.BASE_URL}ocr`, location.origin).href
    const scheduler = createScheduler()
    await Promise.all(
      Array.from({ length: parallel }, async () => scheduler.addWorker(await createWorker('deu', 1, { workerPath: `${base}/worker.min.js`, corePath: base, langPath: base }))),
    )
    return scheduler
  }
  const recognize = async (canvas: HTMLCanvasElement) => (await (await (starting ??= start())).addJob('recognize', canvas)).data.text

  const files: Scan['files'] = []
  const texts: Promise<string>[] = []
  const running = new Set<Promise<string>>()
  let done = 0
  const report = () => progress(`Lese … ${done} von ${list.length} fertig`)
  const track = async (text: Promise<string>) => {
    texts.push(text)
    running.add(text)
    void text.then(() => { running.delete(text); done++; report() }, () => {})
    // Nicht mehr Bilder vorbereiten, als gerade gelesen werden können.
    if (running.size >= parallel) await Promise.race(running)
  }
  try {
    report()
    for (const file of list) {
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        if (file.size > MAX_PDF) throw new Error(`„${file.name}“ ist größer als 8 MB.`)
        files.push({ name: file.name, mime: 'application/pdf', size: file.size, dataUrl: await readDataUrl(file) })
        await track(readPdf(file, recognize))
      } else {
        const { canvas, blob } = await toJpeg(file)
        files.push({ name: file.name.replace(/\.\w+$/, '.jpg'), mime: 'image/jpeg', size: blob.size, dataUrl: await readDataUrl(blob) })
        await track(recognize(prepare(canvas)))
      }
    }
    return { text: (await Promise.all(texts)).join('\n'), files }
  } finally {
    await Promise.allSettled(texts)
    await (await starting)?.terminate()
  }
}
