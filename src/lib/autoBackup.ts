import { liveQuery } from 'dexie'
import { createBackup, missingFiles, parseBackup } from './backup'

type Picker = (options: { suggestedName: string }) => Promise<FileSystemFileHandle>
const picker = (globalThis as typeof globalThis & { showSaveFilePicker?: Picker }).showSaveFilePicker
export const supported = !!picker

type Status = { active: boolean; message: string; error?: boolean }
let status: Status = { active: false, message: '' }
const listeners = new Set<() => void>()
export const snapshot = () => status
export function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
function publish(next: Status) {
  status = next
  listeners.forEach(fn => fn())
}

let cancel: (() => void) | undefined
export function stopBackup() {
  cancel?.()
  cancel = undefined
  publish({ active: false, message: '' })
}

export async function startBackup() {
  if (!picker || status.active) return
  try {
    const file = await picker.call(window, { suggestedName: 'service-garage-auto-' + Date.now() + '.json' })
    let previous = await file.getFile()
    if (previous.size) {
      publish({ active: false, error: true, message: 'Bitte eine neue Datei wählen. Vorhandene Sicherungen bleiben erhalten.' })
      return
    }
    let stopped = false
    let pending = ''
    let note = ''
    let busy = false
    function fail() {
      if (stopped) return
      stopBackup()
      publish({ active: false, error: true, message: 'Automatische Sicherung gestoppt. Bitte manuell sichern und eine neue Datei wählen.' })
    }
    // Nur ein Schreibvorgang gleichzeitig. Bei mehreren Änderungen zählt der letzte Stand.
    async function flush() {
      if (busy) return
      busy = true
      try {
        while (pending && !stopped) {
          const content = pending
          pending = ''
          const current = await file.getFile()
          if (current.lastModified !== previous.lastModified || current.size !== previous.size) throw Error()
          if (stopped) return
          const stream = await file.createWritable()
          try {
            await stream.write(content)
            if (stopped) { await stream.abort(); return }
            await stream.close()
          } catch (error) {
            await stream.abort().catch(() => {})
            throw error
          }
          previous = await file.getFile()
          if (!stopped && !pending) publish({ active: true, message: file.name + ' · Gesichert um ' + new Date().toLocaleTimeString('de-DE') + note })
        }
      } catch { fail() }
      finally { busy = false }
    }
    publish({ active: true, message: 'Sicherung läuft …' })
    const subscription = liveQuery(createBackup).subscribe({
      next(backup) {
        try {
          const content = JSON.stringify(backup)
          const missing = missingFiles(parseBackup(content)).length
          note = missing ? ` · Achtung: ${missing} Datei(en) ohne Inhalt, siehe Dokumente` : ''
          pending = content
          publish({ active: true, message: 'Sicherung läuft …' })
          void flush()
        } catch { fail() }
      },
      error: fail,
    })
    cancel = () => { stopped = true; subscription.unsubscribe() }
  } catch (error) {
    if ((error as Error).name !== 'AbortError') publish({ active: false, error: true, message: 'Datei konnte nicht geöffnet werden.' })
  }
}
