import { ScanText } from 'lucide-react'
import { useState } from 'react'
import { maintenanceFields } from '../features/fields'
import { useData } from '../hooks/useData'
import { findSameEntry, mergeEntry } from '../lib/invoice/merge'
import { parseInvoice } from '../lib/invoice/parse'
import { scanFiles, type Scan } from '../lib/invoice/read'
import { save } from '../lib/repo'
import type { MaintenanceEntry } from '../types'
import { EntityForm } from './EntityForm'
import { Modal } from './ui'

interface Draft {
  initial: Partial<MaintenanceEntry>
  existing: boolean
  files: Scan['files']
}

/** Füllt einen Wartungseintrag aus Rechnungsfotos oder PDFs vor. Gespeichert wird erst nach Prüfung. */
export function InvoiceImport() {
  const { maintenance } = useData()
  const [status, setStatus] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)

  async function read(files: File[]) {
    try {
      const scan = await scanFiles(files, setStatus)
      const values = parseInvoice(scan.text)
      const same = findSameEntry(maintenance, values)
      setDraft({ initial: same ? mergeEntry(same, values) : values, existing: Boolean(same), files: scan.files })
    } catch (err) {
      window.alert(`Die Datei konnte nicht gelesen werden: ${(err as Error)?.message ?? err}`)
    } finally {
      setStatus('')
    }
  }

  return (
    <>
      <label className={`btn btn-primary ${status ? 'pointer-events-none opacity-50' : ''}`}>
        <ScanText size={16} /> {status || 'Aus Rechnung übernehmen'}
        <input type="file" multiple className="sr-only" disabled={Boolean(status)} accept="image/*,.heic,.heif,application/pdf"
          onChange={(e) => { const files = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (files.length) void read(files) }} />
      </label>
      {draft && (
        <Modal title="Erkannte Werte prüfen" onClose={() => setDraft(null)}>
          <p className="mb-3 text-sm text-muted">
            {draft.existing ? 'Zu diesem Termin gibt es schon einen Eintrag. Er wird ergänzt, nicht doppelt angelegt. ' : ''}
            Die Texterkennung kann sich irren. Bitte vergleiche die Werte mit deiner Rechnung.
          </p>
          <EntityForm fields={maintenanceFields} initial={draft.initial}
            onSubmit={async (v) => {
              const entryId = await save('maintenance', v)
              for (const file of draft.files) await save('attachments', { entryId, ...file })
              setDraft(null)
            }} />
        </Modal>
      )}
    </>
  )
}
