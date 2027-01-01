import { Download } from 'lucide-react'
import { useState } from 'react'
import { Modal } from '../../components/ui'
import { downloadBackup } from '../../lib/export'
import { decide, previewCloud, type Car, type Decision, type Preview, type Reason } from '../../lib/sync/service'

const REASON: Record<Reason, string> = {
  first: 'Auf diesem Gerät und in Google Drive liegen bereits Daten.',
  restore: 'Auf diesem Gerät wurde ein Backup eingespielt.',
  missing: 'Auf diesem Gerät fehlen ungewöhnlich viele Datensätze oder sind älter als beim letzten Abgleich.',
  incoming: 'Der Abgleich würde viele Einträge von diesem Gerät entfernen.',
}

const CHOICES: [Decision, string, string][] = [
  ['merge', 'Zusammenführen', 'Alles von beiden Seiten behalten. Bei Unterschieden entscheidest du einzeln.'],
  ['cloud', 'Cloud übernehmen', 'Dieses Gerät erhält den Stand der Cloud. Was nur hier liegt, wird von diesem Gerät entfernt.'],
  ['device', 'Dieses Gerät', 'Der Stand dieses Geräts gilt auch in der Cloud. Was nur dort liegt, wird entfernt, auf anderen Geräten nach Rückfrage.'],
]

/** Hier ist schon klar, was abweicht: Es geht nur darum, ob das Entfernen gewollt ist. */
const INCOMING: [Decision, string, string][] = [
  ['merge', 'Entfernen übernehmen', 'Was auf einem anderen Gerät gelöscht wurde, wird auch hier entfernt.'],
  ['device', 'Alles hier behalten', 'Der Stand dieses Geräts gilt auch in der Cloud. Die anderen Geräte erhalten die Einträge zurück.'],
]

const list = (cars: Car[]) => (
  <ul className="text-sm">
    {cars.map((c) => <li key={c.id} className="break-words">{c.name}: {c.entries} {c.entries === 1 ? 'Eintrag' : 'Einträge'}</li>)}
    {!cars.length && <li className="text-muted">Keine Fahrzeuge.</li>}
  </ul>
)

/** Beim Zusammenführen: gehört das erste Fahrzeug beider Seiten zum selben Auto? */
export function CarQuestion({ clash, value, onChange }: { clash: NonNullable<Preview['clash']>; value?: boolean; onChange: (separate: boolean) => void }) {
  return (
    <fieldset className="rounded-xl border border-amber-400/50 p-3">
      <legend className="px-1 text-sm font-semibold">Ist es dasselbe Auto?</legend>
      <p className="text-sm text-muted">{clash === 'different' ? 'Die Angaben zum ersten Fahrzeug widersprechen sich; es sind wohl zwei verschiedene Autos.' : 'Beide Seiten haben unabhängig voneinander ein erstes Fahrzeug angelegt.'}</p>
      {[[false, 'Dasselbe Auto: Einträge gemeinsam führen'], [true, 'Zwei verschiedene Autos: beide getrennt behalten']].map(([separate, label]) => (
        <label key={String(separate)} className="flex min-h-11 items-center gap-2 text-sm">
          <input type="radio" name="car" className="size-4 shrink-0 accent-(--accent)" checked={value === separate} onChange={() => onChange(separate as boolean)} />
          <span className="min-w-0">{label as string}</span>
        </label>
      ))}
    </fieldset>
  )
}

const initial = (clash: Preview['clash']) => (clash === 'different' ? true : clash === 'same' ? false : undefined)

export function DecisionPanel({ reason }: { reason: Reason }) {
  const [preview, setPreview] = useState<Preview>()
  const [choice, setChoice] = useState<Decision>()
  const [separate, setSeparate] = useState<boolean>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function open() {
    setBusy(true)
    setError('')
    try {
      const next = await previewCloud()
      setSeparate(initial(next.clash))
      setChoice(undefined)
      setPreview(next)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function apply() {
    const question = reason === 'incoming' && choice === 'merge' ? 'Die gelöschten Einträge auch auf diesem Gerät entfernen? Sichere vorher ein Backup.'
      : choice === 'cloud' ? 'Den Stand dieses Geräts durch den der Cloud ersetzen? Sichere vorher ein Backup.'
      : choice === 'device' ? 'Den Stand in der Cloud durch den dieses Geräts ersetzen? Sichere vorher ein Backup.'
        : separate ? 'Das erste Fahrzeug dieses Geräts erhält samt Einträgen eine neue Kennung und bleibt neben dem aus der Cloud bestehen. Fortfahren?' : undefined
    if (question && !window.confirm(question)) return
    setBusy(true)
    try {
      await decide(choice!, { separateCar: separate })
      setPreview(undefined)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const choices = reason === 'incoming' ? INCOMING : CHOICES
  const needsCar = choice === 'merge' && preview?.clash !== undefined
  return (
    <div className="rounded-xl border border-amber-400/50 p-3">
      <h3 className="font-semibold">Wie soll abgeglichen werden?</h3>
      <p className="my-1 text-sm text-muted">{REASON[reason]} Bis zu deiner Wahl wird nichts verändert.</p>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void open()}>{busy && !preview ? 'Lese …' : 'Vergleichen und wählen'}</button>
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
      {preview && (
        <Modal title="Abgleich wählen" onClose={() => setPreview(undefined)}>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0"><h3 className="text-sm font-semibold">Dieses Gerät</h3>{list(preview.local)}</div>
              <div className="min-w-0"><h3 className="text-sm font-semibold">Cloud</h3>{list(preview.remote)}</div>
            </div>
            {preview.removed !== undefined && <p className="text-sm text-amber-300">Beim Übernehmen würden {preview.removed} Datensätze von diesem Gerät entfernt.</p>}
            {preview.damaged.map((d) => <p key={d} className="text-sm text-amber-300">{d}</p>)}
            <fieldset>
              <legend className="sr-only">Art des Abgleichs</legend>
              {choices.map(([value, label, hint]) => (
                <label key={value} className={`flex min-h-11 items-start gap-2 py-2 text-sm ${value === 'cloud' && !preview.remote.length ? 'opacity-50' : ''}`}>
                  <input type="radio" name="decision" className="mt-1 size-4 shrink-0 accent-(--accent)" checked={choice === value} disabled={value === 'cloud' && !preview.remote.length} onChange={() => setChoice(value)} />
                  <span className="min-w-0"><span className="font-medium">{label}</span><span className="block text-muted">{hint}</span></span>
                </label>
              ))}
            </fieldset>
            {needsCar && <CarQuestion clash={preview.clash!} value={separate} onChange={setSeparate} />}
            <div className="flex flex-wrap justify-between gap-2">
              <button type="button" className="btn" onClick={() => void downloadBackup()}><Download size={16} /> Vorher Backup speichern</button>
              <button type="button" className="btn btn-primary" disabled={busy || !choice || (needsCar && separate === undefined)} onClick={() => void apply()}>{busy ? 'Gleiche ab …' : 'Ausführen'}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
