import { ScanText } from 'lucide-react'
import { useState } from 'react'
import { maintenanceFields } from '../features/fields'
import { useData } from '../hooks/useData'
import { useEditingLock } from '../lib/editing'
import { isLoadError } from '../lib/staleApp'
import { scanName } from '../lib/invoice/pdf'
import { findSameEntry, mergeEntry } from '../lib/invoice/merge'
import { parseInvoice } from '../lib/invoice/parse'
import { pdfAttachment, scanFiles, type Scan } from '../lib/invoice/read'
import { createDocument, save } from '../lib/repo'
import { shownVehicle } from '../lib/vehicleState'
import type { MaintenanceEntry } from '../types'
import { EntityForm } from './EntityForm'
import { Modal } from './ui'

interface Draft {
  initial: Partial<MaintenanceEntry>
  existing: boolean
  files: Scan['files']
  pages: Scan['pages']
}

/** Füllt einen Wartungseintrag aus Rechnungsfotos oder PDFs vor. Gespeichert wird erst nach Prüfung. */
export function useInvoiceImport() {
  const { maintenance } = useData()
  const [status, setStatus] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)

  // Während des Lesens nicht aktualisieren, sonst ginge die Auswahl verloren.
  useEditingLock(Boolean(status))

  async function read(files: File[]) {
    // Das Fahrzeug steht beim Start fest.
    const vehicleId = shownVehicle()
    try {
      const scan = await scanFiles(files, setStatus)
      const values = parseInvoice(scan.text)
      const same = findSameEntry(maintenance, values)
      setDraft({ initial: { vehicleId, ...(same ? mergeEntry(same, values) : values) }, existing: Boolean(same), files: scan.files, pages: scan.pages })
    } catch (err) {
      if (!isLoadError(err)) window.alert(`Die Datei konnte nicht gelesen werden: ${(err as Error)?.message ?? err}`)
    } finally {
      setStatus('')
    }
  }

  return {
    button: (
      <label className={`btn btn-primary ${status ? 'pointer-events-none opacity-50' : ''}`}>
        <ScanText size={16} className="shrink-0" /> {status || 'Aus Rechnung übernehmen'}
        <input type="file" multiple className="sr-only" disabled={Boolean(status)} accept="image/*,.heic,.heif,application/pdf"
          onChange={(e) => { const files = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (files.length) void read(files) }} />
      </label>
    ),
    dialog: draft && (
        <Modal title="Erkannte Werte prüfen" onClose={() => setDraft(null)}>
          <p className="mb-3 text-sm text-muted">
            {draft.existing ? 'Zu diesem Termin gibt es schon einen Eintrag. Er wird ergänzt, nicht doppelt angelegt. ' : ''}
            Die Texterkennung kann sich irren. Bitte vergleiche die Werte mit deiner Rechnung.
          </p>
          <EntityForm fields={maintenanceFields} initial={draft.initial}
            onSubmit={async (v) => {
              const entryId = await save('maintenance', v)
              const files = [...draft.files]
              if (draft.pages.length) files.push(await pdfAttachment(draft.pages, scanName(v.title, v.date)))
              for (const file of files) await createDocument({ ...file, links: [{ table: 'maintenance', id: entryId }] })
              setDraft(null)
            }} />
        </Modal>
    ),
  }
}
