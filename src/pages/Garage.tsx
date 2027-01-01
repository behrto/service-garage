import { Archive, ArchiveRestore, BadgeEuro, CarFront, ImagePlus, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { EntityForm } from '../components/EntityForm'
import { Photo } from '../components/Gallery'
import { Details, Empty, Modal, PageHeader } from '../components/ui'
import { soldVehicleFields, vehicleFields } from '../features/fields'
import { useData, useGarage } from '../hooks/useData'
import { garageStats, type GarageEntry } from '../lib/calc/garage'
import { deleteBlocker, isActive, vehicleLabel } from '../lib/calc/vehicles'
import { useEditingLock } from '../lib/editing'
import { downloadBackup } from '../lib/export'
import { fmtDate, fmtEur, fmtKm, today } from '../lib/format'
import { photoToJpeg } from '../lib/invoice/read'
import { addVehicle, deleteVehicle, patchSettings, save, selectVehicle, setVehicleImage, setVehicleStatus, vehicleContents, type VehicleSale } from '../lib/repo'
import type { Vehicle } from '../types'
import { dueText } from './taskText'

type Dialog =
  | { kind: 'add' }
  | { kind: 'edit' | 'sell'; vehicle: Vehicle }
  | { kind: 'delete'; vehicle: Vehicle; entries: number; files: number }

const badge = 'rounded-full border border-line bg-raised px-2.5 py-0.5 text-xs font-medium'
const amount = (e: GarageEntry, value: number) => `${e.incomplete ? 'mind. ' : ''}${fmtEur(value)}`

const report = (action: Promise<unknown>) => action.catch((err) => window.alert((err as Error).message))

function DeleteForm({ vehicle, entries, files, onDone }: { vehicle: Vehicle; entries: number; files: number; onDone: () => void }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const label = vehicleLabel(vehicle)
  useEditingLock(true)
  return (
    <form className="space-y-3 text-sm" onSubmit={async (e) => {
      e.preventDefault()
      setBusy(true)
      try {
        await deleteVehicle(vehicle.id)
        onDone()
      } catch (err) {
        window.alert(`Löschen fehlgeschlagen: ${(err as Error).message}`)
        setBusy(false)
      }
    }}>
      <p><strong className="break-words">{label}</strong> wird mit {entries} {entries === 1 ? 'Eintrag' : 'Einträgen'} und {files} {files === 1 ? 'Datei' : 'Dateien'} endgültig gelöscht. Das lässt sich nicht rückgängig machen. Andere Fahrzeuge bleiben unverändert.</p>
      <button type="button" className="btn" onClick={() => void report(downloadBackup())}>Vorher Backup speichern</button>
      <label className="block">Zum Bestätigen den Namen eingeben: <span className="break-words font-semibold">{label}</span>
        <input className="input mt-1" value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
      </label>
      <div className="flex justify-end">
        <button className="btn btn-primary" disabled={busy || typed.trim() !== label.trim()}>Endgültig löschen</button>
      </div>
    </form>
  )
}

export default function Garage() {
  const { settings, vehicle: selected } = useData()
  const all = useGarage()
  const [dialog, setDialog] = useState<Dialog>()
  const [totals, setTotals] = useState(false)
  if (!all) return <p className="text-muted">Lade …</p>

  const entries = garageStats(all, settings, today())
  const close = () => setDialog(undefined)
  const active = entries.filter((e) => isActive(e.vehicle))
  const former = entries.filter((e) => !isActive(e.vehicle))

  async function upload(id: string, file: File) {
    await report((async () => setVehicleImage(id, await photoToJpeg(file)))())
  }

  const card = (e: GarageEntry) => {
    const v = e.vehicle
    const label = vehicleLabel(v)
    const image = all.images.find((i) => i.vehicleId === v.id)
    const current = isActive(v)
    const standard = settings.defaultVehicleId === v.id
    const due = (state: GarageEntry['next'], title: boolean) => (state ? [title && state.task.title, dueText(state)].filter(Boolean).join(': ') : 'offen')
    return (
      <li key={v.id} className={`card min-w-0 ${selected.id === v.id ? 'border-accent' : ''}`}>
        <div className="mb-3 grid aspect-16/9 place-items-center overflow-hidden rounded-lg border border-line bg-bg">
          {image ? <Photo id={image.id} alt={`Bild von ${label}`} className="size-full object-cover" /> : <CarFront size={48} className="text-muted" />}
        </div>
        <h3 className="break-words text-lg font-semibold">{label}</h3>
        <p className="mt-1 flex flex-wrap gap-1 empty:hidden">
          {selected.id === v.id && <span className={badge}>Ausgewählt</span>}
          {standard && <span className={badge}>Standard</span>}
          {!current && <span className={badge}>{v.status}{v.soldDate && ` am ${fmtDate(v.soldDate)}`}</span>}
        </p>
        <Details items={[
          ['Kilometerstand', fmtKm(v.currentKm)],
          [`Kosten ${today().slice(0, 4)}`, amount(e, e.thisYear)],
          ['Kosten gesamt', amount(e, e.total)],
          ...(current ? ([
            ['Nächste Wartung', due(e.next, true)],
            ['Nächste HU', e.hu?.dueDate ? fmtDate(e.hu.dueDate) : 'nicht eingetragen'],
            ['Aufgaben', `${e.overdue} überfällig · ${e.soon} demnächst · ${e.open} offen`],
          ] as [string, string][]) : []),
        ]} />
        <div className="no-print mt-3 flex flex-wrap gap-2">
          {selected.id !== v.id && <button className="btn btn-primary" onClick={() => void report(selectVehicle(v.id))}>Wechseln</button>}
          <button className="btn" onClick={() => setDialog({ kind: 'edit', vehicle: v })}><Pencil size={15} /> Bearbeiten</button>
          <label className="btn focus-within:border-accent">
            <ImagePlus size={15} /> {image ? 'Bild ändern' : 'Bild wählen'}
            <input type="file" className="sr-only" accept="image/*,.heic,.heif" aria-label={`Bild für ${label}`} onChange={(ev) => { const file = ev.currentTarget.files?.[0]; ev.currentTarget.value = ''; if (file) void upload(v.id, file) }} />
          </label>
          {image && <button className="btn" onClick={() => window.confirm(`Bild von „${label}“ entfernen?`) && void report(setVehicleImage(v.id))}>Bild entfernen</button>}
          {current ? (
            <>
              <button className="btn" aria-pressed={standard} onClick={() => void report(Promise.resolve(patchSettings({ defaultVehicleId: standard ? undefined : v.id })))}><Star size={15} /> {standard ? 'Standard aufheben' : 'Als Standard'}</button>
              <button className="btn" onClick={() => window.confirm(`„${label}“ archivieren? Alle Daten bleiben erhalten.`) && void report(setVehicleStatus(v.id, 'Archiviert'))}><Archive size={15} /> Archivieren</button>
              <button className="btn" onClick={() => setDialog({ kind: 'sell', vehicle: v })}><BadgeEuro size={15} /> Verkauft</button>
            </>
          ) : (
            <button className="btn" onClick={() => window.confirm(`„${label}“ reaktivieren?${v.status === 'Verkauft' ? ' Die Verkaufsangaben werden entfernt.' : ''}`) && void report(setVehicleStatus(v.id, 'Aktiv'))}><ArchiveRestore size={15} /> Reaktivieren</button>
          )}
          {!deleteBlocker(all.vehicles, v.id) && (
            <button className="btn" onClick={async () => setDialog({ kind: 'delete', vehicle: v, ...(await vehicleContents(v.id)) })}><Trash2 size={15} /> Löschen</button>
          )}
        </div>
      </li>
    )
  }

  const list = (items: GarageEntry[]) => <ul className="grid gap-4 md:grid-cols-2">{items.map(card)}</ul>
  const sum = (pick: (e: GarageEntry) => number) => entries.reduce((a, e) => a + pick(e), 0)
  const unsure = entries.some((e) => e.incomplete) ? 'mind. ' : ''

  return (
    <>
      <PageHeader title="Garage" subtitle="Jedes Fahrzeug hat eigene Einträge, Aufgaben und Dokumente.">
        <button className="btn btn-primary no-print" onClick={() => setDialog({ kind: 'add' })}><Plus size={16} /> Fahrzeug hinzufügen</button>
      </PageHeader>
      {active.length ? list(active) : <Empty>Kein aktives Fahrzeug.</Empty>}
      {former.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-lg font-semibold">Archiviert und verkauft</h2>
          {list(former)}
        </section>
      )}

      {entries.length > 1 && (
        <section className="card mt-6">
          <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-8">
            <input type="checkbox" className="size-4 shrink-0 accent-(--accent)" checked={totals} onChange={(e) => setTotals(e.target.checked)} />
            Gesamtkosten aller Fahrzeuge anzeigen
          </label>
          {totals && (
            <table className="mt-3 w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="py-1 pr-2 font-medium">Fahrzeug</th><th className="py-1 pr-2 text-right font-medium">{today().slice(0, 4)}</th><th className="py-1 text-right font-medium">Gesamt</th></tr></thead>
              <tbody className="divide-y divide-line">
                {entries.map((e) => (
                  <tr key={e.vehicle.id}><td className="break-all py-2 pr-2">{vehicleLabel(e.vehicle)}</td><td className="py-2 pr-2 text-right">{amount(e, e.thisYear)}</td><td className="py-2 text-right">{amount(e, e.total)}</td></tr>
                ))}
                <tr className="font-semibold"><td className="py-2 pr-2">Summe</td><td className="py-2 pr-2 text-right">{unsure}{fmtEur(sum((e) => e.thisYear))}</td><td className="py-2 text-right">{unsure}{fmtEur(sum((e) => e.total))}</td></tr>
              </tbody>
            </table>
          )}
        </section>
      )}

      {dialog?.kind === 'add' && (
        <Modal title="Fahrzeug hinzufügen" onClose={close}>
          <p className="mb-3 text-sm text-muted">Das neue Fahrzeug bekommt eigene Standardaufgaben. Falls die App noch in weiteren Tabs geöffnet ist, lade diese danach neu. Kauf- und Verkaufspreis zählen nicht zu den laufenden Kosten.</p>
          <EntityForm fields={vehicleFields} initial={{} as Partial<Vehicle>} onSubmit={async (v) => { await selectVehicle(await addVehicle(v)); close() }} />
        </Modal>
      )}
      {dialog?.kind === 'edit' && (
        <Modal title={`${vehicleLabel(dialog.vehicle)} bearbeiten`} onClose={close}>
          <EntityForm fields={vehicleFields} initial={dialog.vehicle} onSubmit={async (v) => { await save('vehicle', v); close() }} />
        </Modal>
      )}
      {dialog?.kind === 'sell' && (
        <Modal title={`${vehicleLabel(dialog.vehicle)} als verkauft markieren`} onClose={close}>
          <p className="mb-3 text-sm text-muted">Alle Daten bleiben einsehbar. Zahlungspläne zählen nur bis zum Verkaufsdatum. Der Verkaufspreis zählt nicht zu den laufenden Kosten.</p>
          <EntityForm fields={soldVehicleFields} initial={{ soldDate: today(), soldKm: dialog.vehicle.currentKm } as VehicleSale}
            onSubmit={async (v) => { await setVehicleStatus(dialog.vehicle.id, 'Verkauft', v); close() }} />
        </Modal>
      )}
      {dialog?.kind === 'delete' && (
        <Modal title="Fahrzeug löschen" onClose={close}>
          <DeleteForm vehicle={dialog.vehicle} entries={dialog.entries} files={dialog.files} onDone={close} />
        </Modal>
      )}
    </>
  )
}
