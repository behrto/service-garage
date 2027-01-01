import { SlideSwitch } from '../components/motion'
import { ChevronRight } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { Attachments } from '../components/Attachments'
import { Crud } from '../components/Crud'
import { EntityForm } from '../components/EntityForm'
import { Details, Modal, PageHeader, Tabs } from '../components/ui'
import { brakeFields, measurementFields, selectableSets, soldFields, tireChangeFields, wheelSetFields } from '../features/fields'
import { bar, mm, WheelSetDetails, WheelStatusBadge } from '../components/WheelSetCard'
import { useData, useTires } from '../hooks/useData'
import { changeProblem, sortChanges, wheelTread } from '../lib/calc/tires'
import { fmtDate, fmtEur, fmtKm, NA, today } from '../lib/format'
import { save } from '../lib/repo'
import type { TireChange, WheelSet } from '../types'

// Die Diagrammbibliothek wird erst bei Bedarf geladen.
const TireCharts = lazy(() => import('../components/TireCharts'))

const TABS = ['Radsätze', 'Reifenwechsel', 'Profil & Druck', 'Auswertung', 'Bremsen'] as const

export function TiresBrakes() {
  const { wheelSets, tireChanges, measurements, brakes, vehicle } = useData()
  const [tab, setTab] = useState<(typeof TABS)[number]>('Radsätze')
  const [selling, setSelling] = useState<WheelSet | null>(null)
  const owned = wheelSets.filter((s) => !s.soldDate)
  const sold = wheelSets.filter((s) => s.soldDate).sort((a, b) => b.soldDate!.localeCompare(a.soldDate!))
  const tires = useTires()
  const [changing, setChanging] = useState<Partial<TireChange> | null>(null)
  const setName = (id: string) => wheelSets.find((s) => s.id === id)?.name ?? 'gelöschter Radsatz'
  const byDate = <T extends { date: string; km?: number }>(a: T, b: T) => b.date.localeCompare(a.date) || (b.km ?? 0) - (a.km ?? 0)
  const mountedId = owned.find((s) => s.mounted)?.id ?? owned[0]?.id

  const setCard = (s: WheelSet) => {
    const info = tires[s.id]
    const change = (action: TireChange['action']) => setChanging({ action, wheelSetId: s.id, date: today(), km: vehicle.currentKm })
    return (
      <>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          <WheelStatusBadge info={info} />
          {s.soldDate ? (
            <button className="btn no-print text-xs" onClick={() => save('wheelSets', { ...s, soldDate: undefined, soldPrice: undefined, soldKm: undefined, disposed: undefined })}>Abgang rückgängig</button>
          ) : (
            <>
              {(!s.mounted || !info.mileage.intervals.length) && <button className="btn no-print text-xs" onClick={() => change('Montage')}>{s.mounted ? 'Montage nachtragen' : 'Montieren'}</button>}
              {s.mounted && <button className="btn no-print text-xs" onClick={() => change('Demontage')}>Einlagern</button>}
              <button className="btn no-print text-xs" onClick={() => setSelling(s)}>Verkauft / entsorgt</button>
            </>
          )}
        </div>
        <WheelSetDetails info={info} />
        <Attachments compact table="wheelSets" id={s.id} title={s.name} date={s.boughtDate} />
      </>
    )
  }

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
          {changing && (
            <Modal title={changing.action === 'Demontage' ? 'Radsatz einlagern' : 'Radsatz montieren'} onClose={() => setChanging(null)}>
              <EntityForm fields={tireChangeFields(owned)} initial={changing}
                onSubmit={async (v) => {
                  await save('tireChanges', v as TireChange)
                  setChanging(null)
                }} />
            </Modal>
          )}
          {selling && (
            <Modal title={`${selling.name} abgeben`} onClose={() => setSelling(null)}>
              <EntityForm fields={soldFields} initial={{ ...selling, soldDate: today(), soldKm: selling.mounted ? vehicle.currentKm : undefined }}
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
          items={sortChanges(tireChanges).reverse()}
          fields={(c) => tireChangeFields(selectableSets(wheelSets, c.wheelSetId))}
          noun="Reifenwechsel"
          template={() => ({ date: today(), km: vehicle.currentKm })}
          title={(c) => `${setName(c.wheelSetId)} ${c.action === 'Demontage' ? 'demontiert' : 'montiert'}`}
          empty="Noch keine Wechsel erfasst. Die Laufleistung je Radsatz wird ab dem ersten Eintrag berechnet."
          render={(c) => (
            <>
              {changeProblem(c, tireChanges, wheelSets) && <p className="text-sm text-amber-300">{changeProblem(c, tireChanges, wheelSets)}</p>}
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
                ['Profil vorne L / R', `${mm(wheelTread(m, 'fl'))} / ${mm(wheelTread(m, 'fr'))}`],
                ['Profil hinten L / R', `${mm(wheelTread(m, 'rl'))} / ${mm(wheelTread(m, 'rr'))}`],
                ['Druck v / h', `${bar(m.pressureFront)} / ${bar(m.pressureRear)}`],
                ['Notizen', m.notes ?? '–'],
              ]}
            />
          )}
        />
      )}

      {tab === 'Auswertung' && (
        <Suspense fallback={<p className="text-sm text-muted">Lade …</p>}>
          <TireCharts tires={Object.values(tires)} />
        </Suspense>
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
              <Attachments compact table="brakes" id={b.id} title={`${b.part} ${b.axle}`} date={b.date} />
            </>
          )}
        />
      )}
      </SlideSwitch>
    </>
  )
}
