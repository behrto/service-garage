import { SlideSwitch } from '../components/motion'
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Crud } from '../components/Crud'
import { EntityForm } from '../components/EntityForm'
import { Details, Modal, PageHeader, Tabs } from '../components/ui'
import { brakeFields, measurementFields, selectableSets, soldFields, tireChangeFields, wheelSetFields } from '../features/fields'
import { useData } from '../hooks/useData'
import { tireMileage } from '../lib/calc/tires'
import { daysBetween, fmtDate, fmtEur, fmtKm, fmtNum, NA, today } from '../lib/format'
import { mountWheelSet, save } from '../lib/repo'
import type { WheelSet } from '../types'

/** Alter aus der DOT-Angabe (Kalenderwoche + Jahr, z. B. 1230 = Woche 12/2030). */
function dotAge(dot?: string) {
  const m = dot?.match(/(\d{2})(\d{2})$/)
  if (!m || +m[1] < 1 || +m[1] > 53) return NA
  const made = new Date(Date.UTC(2000 + +m[2], 0, 1 + (+m[1] - 1) * 7)).toISOString().slice(0, 10)
  const years = daysBetween(made, today()) / 365
  return years < 0 ? NA : `${fmtNum(years)} Jahre`
}

const bar = (v?: number) => (v === undefined ? NA : `${fmtNum(v)} bar`)
const mm = (v?: number) => (v === undefined ? '–' : `${fmtNum(v)} mm`)
const TABS = ['Radsätze', 'Reifenwechsel', 'Profil & Druck', 'Bremsen'] as const

export function TiresBrakes() {
  const { wheelSets, tireChanges, measurements, brakes, vehicle } = useData()
  const [tab, setTab] = useState<(typeof TABS)[number]>('Radsätze')
  const [selling, setSelling] = useState<WheelSet | null>(null)
  const owned = wheelSets.filter((s) => !s.soldDate)
  const sold = wheelSets.filter((s) => s.soldDate).sort((a, b) => b.soldDate!.localeCompare(a.soldDate!))
  const mileage = tireMileage(tireChanges, vehicle.currentKm, sold.map((s) => s.id))
  const setName = (id: string) => wheelSets.find((s) => s.id === id)?.name ?? 'gelöschter Radsatz'
  const byDate = <T extends { date: string; km?: number }>(a: T, b: T) => b.date.localeCompare(a.date) || (b.km ?? 0) - (a.km ?? 0)
  const mountedId = owned.find((s) => s.mounted)?.id ?? owned[0]?.id

  const setCard = (s: WheelSet) => (
    <>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
        {s.soldDate ? (
          <>
            <span className="rounded-full border border-line bg-raised px-2.5 py-0.5 text-xs font-medium">Verkauft am {fmtDate(s.soldDate)}{s.soldPrice !== undefined && ` für ${fmtEur(s.soldPrice)}`}</span>
            <button className="btn no-print text-xs" onClick={() => save('wheelSets', { ...s, soldDate: undefined, soldPrice: undefined })}>Verkauf rückgängig</button>
          </>
        ) : (
          <>
            {s.mounted ? <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-fg">Aktuell montiert</span> : <button className="btn no-print text-xs" onClick={() => mountWheelSet(s.id)}>Als montiert markieren</button>}
            <button className="btn no-print text-xs" onClick={() => setSelling(s)}>Als verkauft markieren</button>
          </>
        )}
      </div>
      <Details
        items={[
          ['Saison', s.season ?? NA],
          ['Felge', [s.rim, s.rimSize, s.offset && `ET${s.offset}`, s.boltPattern].filter(Boolean).join(' · ') || NA],
          ['Farbe', s.color ?? NA],
          ['Reifen', s.tireModel ?? NA],
          ['Größe', s.tireSize ?? NA],
          ['Richtdruck v / h', `${bar(s.pressureFront)} / ${bar(s.pressureRear)}`],
          ['DOT / Alter', s.dot ? `${s.dot} · ${dotAge(s.dot)}` : NA],
          ['Einlagerung', s.storage ?? NA],
          ['Laufleistung', mileage[s.id] === undefined ? NA : `${fmtKm(mileage[s.id])} (laut Wechseln)`],
        ]}
      />
      {s.notes && <p className="mt-2 text-sm text-muted">{s.notes}</p>}
    </>
  )

  return (
    <>
      <PageHeader title="Reifen & Bremsen" />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <SlideSwitch index={TABS.indexOf(tab)}>

      {tab === 'Radsätze' && (
        <>
          <Crud
            table="wheelSets"
            items={[...owned].sort((a, b) => Number(b.mounted) - Number(a.mounted))}
            fields={wheelSetFields}
            noun="Radsatz"
            title={(s) => s.name}
            empty="Noch kein Radsatz angelegt."
            render={setCard}
          />
          {sold.length > 0 && (
            <details className="group mt-6">
              <summary className="mb-3 flex cursor-pointer list-none items-center gap-2 font-semibold text-muted [&::-webkit-details-marker]:hidden">
                <ChevronRight size={16} className="transition-transform group-open:rotate-90" />
                Ehemalige Radsätze ({sold.length})
              </summary>
              <Crud table="wheelSets" items={sold} fields={wheelSetFields} noun="Radsatz" title={(s) => s.name} empty="" render={setCard} noAdd collapsible />
            </details>
          )}
          {selling && (
            <Modal title={`${selling.name} als verkauft markieren`} onClose={() => setSelling(null)}>
              <EntityForm fields={soldFields} initial={{ ...selling, soldDate: today() }}
                onSubmit={async (v) => {
                  await save('wheelSets', { ...v, mounted: false })
                  setSelling(null)
                }} />
            </Modal>
          )}
        </>
      )}

      {tab === 'Reifenwechsel' && (
        <Crud
          table="tireChanges"
          items={[...tireChanges].sort(byDate)}
          fields={(c) => tireChangeFields(selectableSets(wheelSets, c.wheelSetId))}
          noun="Reifenwechsel"
          template={() => ({ date: today(), km: vehicle.currentKm })}
          title={(c) => `${setName(c.wheelSetId)} montiert`}
          empty="Noch keine Wechsel erfasst. Die Laufleistung je Radsatz wird ab dem ersten Eintrag berechnet."
          onSaved={(c) => {
            if (!sold.some((x) => x.id === c.wheelSetId) && tireChanges.every((o) => o.id === c.id || o.km <= c.km)) return mountWheelSet(c.wheelSetId)
          }}
          render={(c) => (
            <>
              <p className="text-sm text-muted">{fmtDate(c.date)} · {fmtKm(c.km)}</p>
              <Details items={[['Kosten', fmtEur(c.cost)], ['Werkstatt', c.workshop ?? NA], ['Notizen', c.notes ?? '–']]} />
            </>
          )}
        />
      )}

      {tab === 'Profil & Druck' && (
        <Crud
          table="measurements"
          items={[...measurements].sort(byDate)}
          fields={(m) => measurementFields(selectableSets(wheelSets, m.wheelSetId))}
          noun="Messung"
          template={() => ({ date: today(), km: vehicle.currentKm, wheelSetId: mountedId })}
          title={(m) => `${fmtDate(m.date)} · ${setName(m.wheelSetId)}`}
          empty="Noch keine Messungen erfasst."
          render={(m) => (
            <Details
              items={[
                ['Kilometerstand', fmtKm(m.km)],
                ['Profil vorne L / R', `${mm(m.fl)} / ${mm(m.fr)}`],
                ['Profil hinten L / R', `${mm(m.rl)} / ${mm(m.rr)}`],
                ['Druck v / h', `${bar(m.pressureFront)} / ${bar(m.pressureRear)}`],
                ['Notizen', m.notes ?? '–'],
              ]}
            />
          )}
        />
      )}

      {tab === 'Bremsen' && (
        <Crud
          table="brakes"
          items={[...brakes].sort(byDate)}
          fields={brakeFields}
          noun="Bremseneintrag"
          template={() => ({ date: today(), km: vehicle.currentKm, action: 'Kontrolle' as const })}
          title={(b) => `${b.part} ${b.axle} – ${b.action}`}
          empty="Noch keine Bremseneinträge."
          render={(b) => (
            <>
              <p className="text-sm text-muted">{fmtDate(b.date)} · {fmtKm(b.km)}</p>
              <Details items={[['Zustand', b.condition ?? NA], ['Reststärke', b.thickness === undefined ? NA : mm(b.thickness)], ['Kosten', fmtEur(b.cost)], ['Notizen', b.notes ?? '–']]} />
            </>
          )}
        />
      )}
      </SlideSwitch>
    </>
  )
}
