import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { EntityForm } from '../components/EntityForm'
import { Details, PageHeader } from '../components/ui'
import { soldVehicleFields, vehicleFields, type Field } from '../features/fields'
import { useData } from '../hooks/useData'
import { fmtDate, fmtEur, fmtKm, fmtNum, NA } from '../lib/format'
import { save } from '../lib/repo'
import type { Vehicle } from '../types'

function display({ key, type }: Field<Vehicle>, vehicle: Vehicle) {
  const value = vehicle[key]
  if (value === undefined || value === '') return NA
  if (type === 'date') return fmtDate(String(value))
  if (/km$/i.test(key)) return fmtKm(Number(value))
  if (/price$/i.test(key)) return fmtEur(Number(value))
  // Das Modelljahr ist keine Menge und bekommt keinen Tausenderpunkt.
  return type === 'number' && key !== 'modelYear' ? fmtNum(Number(value)) : String(value)
}

export function VehiclePage() {
  const { vehicle } = useData()
  const [editing, setEditing] = useState(false)
  return (
    <>
      <PageHeader title="Fahrzeugdaten" subtitle="Leere Felder gelten als nicht dokumentiert">
        {editing
          ? <button className="btn" onClick={() => setEditing(false)}>Abbrechen</button>
          : <button className="btn btn-primary" onClick={() => setEditing(true)}><Pencil size={15} /> Editieren</button>}
      </PageHeader>
      <div className="card">
        {editing ? (
          <EntityForm fields={vehicleFields} initial={vehicle} onSubmit={async (v) => { await save('vehicle', v); setEditing(false) }} />
        ) : (
          <Details items={[
            ...vehicleFields,
            ...(vehicle.status === 'Verkauft' ? soldVehicleFields : []),
          ].map((f) => [f.label, display(f, vehicle)] as [string, string])} />
        )}
      </div>
    </>
  )
}
