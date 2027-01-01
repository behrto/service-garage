import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { Attachments } from '../components/Attachments'
import { Crud } from '../components/Crud'
import { Gallery } from '../components/Gallery'
import { SlideSwitch } from '../components/motion'
import { Details, Empty, PageHeader, Stat, Tabs } from '../components/ui'
import { linkOptions, modificationFields } from '../features/fields'
import { useData } from '../hooks/useData'
import { filterMods, history, isPlanned, modCosts, modStats, MOD_SORTS, safeLink, type ModSort } from '../lib/calc/modifications'
import { fmtDate, fmtEur, fmtKm, NA, today } from '../lib/format'
import { APPROVALS, MOD_CATEGORIES, MOD_STATUS, type Modification } from '../types'

const atLeast = (incomplete: boolean, value?: number) => (value === undefined ? NA : `${incomplete ? 'mind. ' : ''}${fmtEur(value)}`)

function ModDetails({ mod }: { mod: Modification }) {
  const data = useData()
  const c = modCosts(mod, data)
  const links = linkOptions(data.maintenance, data.expenses).filter((o) => mod.linkedIds?.includes(o.value))
  const href = safeLink(mod.link)
  const own = (value?: number) => (c.linked && value !== undefined ? `${fmtEur(value)} (zählt nicht, siehe Verknüpfung)` : fmtEur(value))
  const text = (items: [string, string | undefined][]) => items.filter((i): i is [string, string] => Boolean(i[1]))
  return (
    <>
      <Details
        items={[
          ['Kaufpreis', own(mod.price)],
          ['Einbaukosten', own(mod.installCost)],
          ['Weitere Kosten', fmtEur(mod.otherCost)],
          ...(c.linked ? ([['Verknüpfte Einträge', atLeast(c.incomplete, c.linkedSum)]] as [string, string][]) : []),
          [isPlanned(mod) ? 'Geplante Gesamtkosten' : 'Gesamtkosten', atLeast(c.incomplete, c.total)],
          ...(c.proceedsLabel ? ([
            [c.proceedsLabel === 'Verkauf' ? 'Verkaufserlös' : 'Erstattung', fmtEur(c.proceeds)],
            ['Nettokosten', c.incomplete ? `unsicher: ${fmtEur(c.net)}` : fmtEur(c.net)],
          ] as [string, string][]) : []),
        ]}
      />
      {links.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm text-muted">
          {links.map((l) => <li key={l.value} className="break-words">{l.label}</li>)}
        </ul>
      )}
      <div className="mt-3 border-t border-line">
        <Details
          items={[
            ['Kaufdatum', fmtDate(mod.purchaseDate)],
            ['Einbaudatum', fmtDate(mod.installDate)],
            ['Kilometerstand', fmtKm(mod.km)],
            ...text([
              ['Geplanter Einbau', mod.plannedDate && fmtDate(mod.plannedDate)],
              ['Hersteller', mod.maker], ['Modell', mod.model], ['Teilenummer', mod.partNumber],
              ['Händler', mod.vendor], ['Einbauort', mod.place], ['Werkstatt', mod.workshop],
              ['Garantie bis', mod.warrantyEnd && fmtDate(mod.warrantyEnd)],
              ['Nachkontrolle am', mod.checkDate && fmtDate(mod.checkDate)],
              ['Verkauft am', mod.soldDate && fmtDate(mod.soldDate)],
              ['Erstattet am', mod.refundDate && fmtDate(mod.refundDate)],
            ]),
          ]}
        />
      </div>
      {href && <a href={href} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm text-accent-text underline sm:min-h-0"><ExternalLink size={14} /> Produktseite öffnen</a>}
      <div className="mt-3 border-t border-line pt-3">
        <h4 className="text-sm font-semibold">Zulassung</h4>
        <Details
          items={[
            ...APPROVALS.map(([key, label]) => [label, mod[key] ?? 'Unbekannt'] as [string, string]),
            ...(mod.registered === 'Ja' ? ([['Eingetragen am', fmtDate(mod.registeredDate)]] as [string, string][]) : []),
          ]}
        />
        <p className="mt-2 text-xs text-muted">Das sind deine eigenen Angaben. Die App bewertet nicht, ob ein Umbau zulässig ist.</p>
      </div>
      {mod.notes && <p className="mt-2 whitespace-pre-line text-sm text-muted">{mod.notes}</p>}
      <Gallery entryId={mod.id} />
      <Attachments table="modifications" id={mod.id} title={mod.title} date={mod.purchaseDate} />
    </>
  )
}

export default function Modifications() {
  const data = useData()
  const { modifications, settings } = data
  const [tab, setTab] = useState<'Umbauten' | 'Umbauhistorie'>('Umbauten')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState<ModSort>('Neueste zuerst')
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  const stats = modStats(data, today(), settings.soonDays)
  const items = filterMods(modifications, data, { query, category, status, sort })
  const fields = modificationFields(linkOptions(data.maintenance, data.expenses))
  const events = history(modifications)

  return (
    <>
      <PageHeader title="Umbauten & Zubehör">
        <div ref={setSlot} />
      </PageHeader>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Ausgaben" value={`${stats.spentIncomplete ? 'mind. ' : ''}${fmtEur(stats.spent)}`} hint="gesamt, abzüglich Erlöse" />
        <Stat label="Geplant" value={`${stats.plannedIncomplete ? 'mind. ' : ''}${fmtEur(stats.plannedSum)}`} hint={`${stats.planned} geplant oder bestellt`} />
        <Stat label="Verbaut" value={stats.installed} hint="Änderungen" />
        <Stat label="Eintragungen" value={stats.openRegistrations} hint="offen" />
        <Stat label="Garantien" value={stats.expiring} hint={`enden in ${Math.max(30, settings.soonDays)} Tagen`} />
      </div>
      <Tabs tabs={['Umbauten', 'Umbauhistorie'] as const} value={tab} onChange={setTab} />
      <SlideSwitch index={tab === 'Umbauten' ? 0 : 1}>
        {tab === 'Umbauten' ? (
          <>
            <div className="no-print mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
              <input type="search" className="input col-span-2 md:col-span-1" placeholder="Suchen …" aria-label="Umbauten durchsuchen" value={query} onChange={(e) => setQuery(e.target.value)} />
              <select className="input" aria-label="Kategorie filtern" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Alle Kategorien</option>
                {MOD_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <select className="input" aria-label="Status filtern" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Alle Status</option>
                {MOD_STATUS.map((s) => <option key={s}>{s}</option>)}
              </select>
              <select className="input col-span-2 md:col-span-1" aria-label="Sortierung" value={sort} onChange={(e) => setSort(e.target.value as ModSort)}>
                {MOD_SORTS.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
            <Crud
              table="modifications"
              items={items}
              fields={fields}
              noun="Umbau"
              toolbarTarget={slot}
              collapsible
              template={() => ({ status: 'Geplant' as const, linkedIds: [] })}
              title={(m) => m.title}
              empty={modifications.length ? 'Keine Treffer für diese Filter.' : 'Noch keine Umbauten oder Zubehörteile erfasst.'}
              summary={(m) => {
                const c = modCosts(m, data)
                return (
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                    <span className="rounded-full border border-line bg-raised px-2.5 py-0.5 text-xs font-medium text-zinc-100">{m.status}</span>
                    <span>{m.category}</span>
                    <span>{c.total === undefined ? 'Kosten nicht dokumentiert' : atLeast(c.incomplete, c.total)}</span>
                  </p>
                )
              }}
              render={(m) => <ModDetails mod={m} />}
            />
          </>
        ) : events.length ? (
          <ul className="card divide-y divide-line">
            {events.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-x-3 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block break-words font-medium">{e.mod.title}</span>
                  <span className="text-xs text-muted">{e.event} · {e.mod.category}</span>
                </span>
                <span className="text-muted">{e.date ? fmtDate(e.date) : 'ohne Datum'}</span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Noch keine Einträge.</Empty>
        )}
      </SlideSwitch>
    </>
  )
}
