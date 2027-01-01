import { useState } from 'react'
import { proposals, type Proposal } from '../../lib/calc/documents'
import { useEditingLock } from '../../lib/editing'
import { documentBytes } from '../../lib/documentFiles'
import { fmtDate } from '../../lib/format'
import { findInvoiceNumber, parseInvoice } from '../../lib/invoice/parse'
import { scanFiles } from '../../lib/invoice/read'
import { updateDocument } from '../../lib/repo'
import { isLoadError } from '../../lib/staleApp'
import type { Attachment, DocMeta } from '../../types'
import { Modal } from '../ui'

/** Lokale Texterkennung. Liefert nur Vorschläge. */
export async function readValues(doc: Attachment, progress: (message: string) => void): Promise<Proposal[] | undefined> {
  try {
    const file = new File([await documentBytes(doc.id)], doc.name, { type: doc.mime })
    const { text } = await scanFiles([file], progress)
    const v = parseInvoice(text)
    return proposals(doc, {
      category: v.category === 'Ölwechsel' || v.category === 'Inspektion' ? v.category : undefined,
      issuer: v.workshop, docDate: v.date, invoiceNumber: findInvoiceNumber(text), amount: v.cost, km: v.km,
    })
  } catch (err) {
    if (!isLoadError(err)) window.alert(`Die Datei konnte nicht gelesen werden: ${(err as Error)?.message ?? err}`)
  }
}

const NUMBERS = ['amount', 'km']

export function OcrReview({ id, found, onClose }: { id: string; found: Proposal[]; onClose: () => void }) {
  const [rows, setRows] = useState(() => found.map((p) => ({ ...p, value: String(p.value) })))
  useEditingLock(true)
  const change = (key: string, patch: { value?: string; checked?: boolean }) => setRows((old) => old.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  async function apply() {
    const patch = Object.fromEntries(rows.filter((r) => r.checked && r.value.trim()).map((r) => [r.key, NUMBERS.includes(r.key) ? Number(r.value) : r.value.trim()]))
    try {
      await updateDocument(id, patch as DocMeta)
      onClose()
    } catch (err) {
      window.alert(`Speichern fehlgeschlagen: ${(err as Error).message}`)
    }
  }

  return (
    <Modal title="Erkannte Angaben prüfen" onClose={onClose}>
      {!rows.length ? <p className="text-sm text-muted">Es wurden keine neuen Angaben erkannt.</p> : (
        <>
          <p className="mb-3 text-sm text-muted">Die Texterkennung kann sich irren. Nur angehakte Werte werden übernommen. Bereits ausgefüllte Felder sind nicht angehakt.</p>
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.key} className="min-w-0">
                <label className="flex min-h-8 items-center gap-2 text-sm font-medium">
                  <input type="checkbox" className="size-4 shrink-0 accent-(--accent)" checked={r.checked} onChange={(e) => change(r.key, { checked: e.target.checked })} />
                  {r.label} übernehmen
                </label>
                <input className="input" aria-label={r.label} type={r.key === 'docDate' ? 'date' : NUMBERS.includes(r.key) ? 'number' : 'text'} step="any"
                  readOnly={r.key === 'category'} value={r.value} onChange={(e) => change(r.key, { value: e.target.value })} />
                {r.current !== undefined && <p className="mt-1 text-xs text-amber-300">Bisher: {r.key === 'docDate' ? fmtDate(String(r.current)) : r.current}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>Abbrechen</button>
        {rows.length > 0 && <button type="button" className="btn btn-primary" disabled={!rows.some((r) => r.checked)} onClick={() => void apply()}>Übernehmen</button>}
      </div>
    </Modal>
  )
}
