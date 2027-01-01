/** Holt Dateiinhalte einzeln aus der Datenbank. */
import { db } from './db'
import { loadAwaiting } from './sync/status'
import { download } from './export'
import { dataUrlBytes } from './files'
import { today } from './format'
import { buildZip } from './zip'
import type { Attachment } from '../types'

export async function documentBytes(id: string) {
  const file = await db.files.get(id)
  if (!file) throw new Error((await loadAwaiting()).includes(id) ? 'Der Inhalt wird noch geladen. Bitte nach dem nächsten Abgleich erneut versuchen.' : 'Der Inhalt dieser Datei ist nicht vorhanden.')
  return dataUrlBytes(file.dataUrl)
}

export async function downloadDocument(doc: Attachment) {
  try {
    download(doc.name, await documentBytes(doc.id), doc.mime)
  } catch (err) {
    window.alert((err as Error).message)
  }
}

/** Liefert die Namen der Dokumente, die ohne Inhalt ausgelassen wurden. */
export async function downloadZip(docs: Attachment[], suffix = '') {
  const present = new Set(await db.files.toCollection().primaryKeys())
  const included = docs.filter((d) => present.has(d.id))
  if (included.length) {
    const zip = await buildZip(included.map((d) => ({ name: d.name, date: new Date(d.createdAt), load: () => documentBytes(d.id) })))
    download(`service-garage-dokumente${suffix}-${today()}.zip`, zip, 'application/zip')
  }
  return docs.filter((d) => !present.has(d.id)).map((d) => d.name)
}
