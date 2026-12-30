import { useState } from 'react'
import { EntityForm } from '../components/EntityForm'
import { PageHeader } from '../components/ui'
import { vehicleFields } from '../features/fields'
import { useData } from '../hooks/useData'
import { save } from '../lib/repo'

export function VehiclePage() {
  const { vehicle } = useData()
  const [saved, setSaved] = useState(false)
  return (
    <>
      <PageHeader title="Fahrzeugdaten" subtitle="Leere Felder gelten als nicht dokumentiert" />
      <div className="card" onChange={() => setSaved(false)}>
        {/* Der Schlüssel lädt das Formular neu, wenn sich die Daten ändern. */}
        <EntityForm key={vehicle.updatedAt} fields={vehicleFields} initial={vehicle} onSubmit={async (v) => { await save('vehicle', v); setSaved(true) }} />
        {saved && <p role="status" className="mt-2 text-right text-sm text-emerald-300">Gespeichert.</p>}
      </div>
    </>
  )
}
