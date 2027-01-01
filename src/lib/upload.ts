/** Prüft ausgewählte Dateien und speichert sie als Dokumente. */
import { today } from './format'
import { detectType, mimeOf, readDataUrl, type FileType } from './files'
import { scanName } from './invoice/pdf'
import { loadPdfjs, photosToPdf, toCanvas } from './invoice/read'
import { shownVehicle } from './vehicleState'
import { createDocument } from './repo'
import { isLoadError } from './staleApp'
import type { FileLink } from '../types'

const MAX_PDF = 8 * 1024 * 1024

interface Checked {
  file: File
  type: FileType
}

async function check(file: File): Promise<Checked> {
  if (!file.size) throw new Error('Die Datei ist leer.')
  const type = detectType(new Uint8Array(await file.slice(0, 1024).arrayBuffer()))
  if (!type) throw new Error('Dieses Format wird nicht unterstützt. Möglich sind PDF, JPG, PNG und HEIC.')
  if (type === 'pdf' && file.size > MAX_PDF) throw new Error('Die PDF-Datei ist größer als 8 MB.')
  try {
    if (type === 'pdf') {
      const pdfjs = await loadPdfjs()
      const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
      try {
        await task.promise
      } catch (err) {
        // Passwortgeschützt ist nicht beschädigt.
        if ((err as Error).name !== 'PasswordException') throw err
      } finally {
        await task.destroy()
      }
    } else {
      // Nur zur Prüfung, ob sich das Bild lesen lässt.
      await toCanvas(file, 64)
    }
  } catch (err) {
    if (isLoadError(err)) throw err
    throw new Error('Die Datei ist beschädigt oder lässt sich nicht lesen.')
  }
  return { file, type }
}

const isImage = (f: File) => f.type.startsWith('image/') || /\.(jpe?g|png|hei[cf])$/i.test(f.name)
export const countImages = (files: File[]) => files.filter(isImage).length

export interface UploadOptions {
  /** Alle Bilder zu einem gemeinsamen PDF zusammenfassen. */
  combine?: boolean
  links?: FileLink[]
  title?: string
  date?: string
}

/** Jede Datei wird einzeln geprüft; Fehler halten die übrigen nicht auf. */
export async function uploadFiles(files: File[], { combine, links = [], title, date }: UploadOptions, progress: (message: string) => void = () => {}) {
  // Das Fahrzeug steht beim Start fest, auch wenn währenddessen gewechselt wird.
  const vehicleId = links.length ? undefined : shownVehicle()
  const errors: string[] = []
  const images: File[] = []
  let saved = 0
  const fail = (name: string, err: unknown) => errors.push(`„${name}“: ${(err as Error)?.message ?? err}`)
  for (const [i, file] of files.entries()) {
    progress(`Speichere ${i + 1} von ${files.length} …`)
    try {
      const { type } = await check(file)
      if (combine && type !== 'pdf') {
        images.push(file)
        continue
      }
      const mime = mimeOf(type)
      await createDocument({
        name: file.name || `Foto_${today()}.${type === 'jpeg' ? 'jpg' : type}`, mime, size: file.size, links, vehicleId,
        dataUrl: await readDataUrl(new Blob([file], { type: mime })),
      })
      saved++
    } catch (err) {
      fail(file.name, err)
    }
  }
  if (images.length) {
    progress('Erstelle PDF …')
    try {
      await createDocument({ ...(await photosToPdf(images, scanName(title, date ?? today()))), links, vehicleId })
      saved++
    } catch (err) {
      fail('Gemeinsames PDF', err)
    }
  }
  return { saved, errors }
}
