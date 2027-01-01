import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Crud } from '../components/Crud'
import { EntityForm } from '../components/EntityForm'
import { Details, Modal, PageHeader, Stat } from '../components/ui'
import ValueCharts from '../components/ValueCharts'
import { scenarioFields, valuationFields } from '../features/fields'
import { useData, useValue } from '../hooks/useData'
import { ignoredReason, lossLabel, scenarios, uncertainty, type Figure } from '../lib/calc/value'
import { fmtDate, fmtEur, fmtKm, fmtNum, NA, today } from '../lib/format'
import { save } from '../lib/repo'
import type { Vehicle } from '../types'

const percent = (n: number) => `${n > 0 ? '+' : ''}${fmtNum(n)} %`

/** Zeigt eine Kennzahl oder den Grund, warum es sie noch nicht gibt. */
function Figured({ label, figure, format }: { label: string; figure: Figure; format: (n: number) => string }) {
  return <Stat label={label} value={figure.value === undefined ? '–' : format(figure.value)} hint={figure.reason} />
}

export default function VehicleValue() {
  const { vehicle, valuations = [] } = useData()
  const a = useValue()
  const [editing, setEditing] = useState<Partial<Vehicle>>()
  const asOf = today()
  const plans = scenarios(vehicle, a)
  const { costs, end } = a
  const gain = a.loss !== undefined && a.loss < 0
  const sign = (n: number) => fmtEur(gain ? -n : n)
  const unsure = costs ? uncertainty(costs) : ''
  const suggestion = a.change.value === undefined ? undefined : Math.round(a.change.value * 10) / 10
  const usable = suggestion !== undefined && suggestion >= -100 && suggestion <= 100

  return (
    <>
      <PageHeader title="Fahrzeugwert" subtitle="Nur aus deinen eigenen Angaben. Die App kennt keine Marktpreise." />

      {a.missing.length > 0 && (
        <p className="card mb-4 text-sm">
          Für die Auswertung fehlt: <strong>{a.missing.join(', ')}</strong>.
          {a.missing.some((m) => m.startsWith('Kauf')) && <> Kaufangaben trägst du in den <Link to="/fahrzeug" className="underline">Fahrzeugdaten</Link> ein.</>}
          {!end && <> Eine Bewertung erfasst du unten.</>}
        </p>
      )}
      {vehicle.status === 'Verkauft' && !a.sold && (
        <p className="card mb-4 text-sm">Das Fahrzeug ist als verkauft markiert, aber Verkaufsdatum oder -preis fehlt. Als Endwert gilt deshalb die letzte Bewertung.</p>
      )}

      {end && (
        <>
          <p className="mb-2 text-sm text-muted">
            {vehicle.purchaseDate ? `Zeitraum: Kauf am ${fmtDate(vehicle.purchaseDate)} bis ${a.sold ? 'Verkauf' : 'letzte Bewertung'} am ${fmtDate(end.date)}` : `Stand ${fmtDate(end.date)}`}
          </p>
          <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-3">
            <Stat label={a.sold ? 'Verkaufspreis' : 'Marktwert'} value={fmtEur(end.value)} hint={`${a.sold ? 'Endwert' : 'eigene Schätzung'} vom ${fmtDate(end.date)}`} />
            <Stat label={lossLabel(a.loss)} value={a.loss === undefined ? '–' : sign(a.loss)} hint={a.loss === undefined ? 'Kaufpreis fehlt' : `Kaufpreis ${fmtEur(vehicle.purchasePrice)}`} />
            <Figured label="Entwicklung pro Jahr" figure={a.change} format={percent} />
            <Figured label={`${lossLabel(a.loss)} je Monat`} figure={a.perMonth} format={sign} />
            <Figured label={`${lossLabel(a.loss)} je Jahr`} figure={a.perYear} format={sign} />
            <Figured label={`${lossLabel(a.loss)} je km`} figure={a.perKm} format={(n) => `${fmtNum((gain ? -n : n) * 100)} ct`} />
          </div>
        </>
      )}

      {(a.dealer || a.private || vehicle.listPrice !== undefined) && (
        <section className="card mb-4">
          <h2 className="font-semibold">Zum Vergleich</h2>
          <p className="text-sm text-muted">Diese Werte fließen nicht in die Wertkurve ein.</p>
          <Details items={[
            ['Händlerankauf', a.dealer ? `${fmtEur(a.dealer.value)} (${fmtDate(a.dealer.date)})` : NA],
            ['Privatverkauf', a.private ? `${fmtEur(a.private.value)} (${fmtDate(a.private.date)})` : NA],
            ['Listenpreis neu', fmtEur(vehicle.listPrice)],
            ...(vehicle.listPrice && end ? [[`${a.sold ? 'Verkaufspreis' : 'Marktwert'} gegenüber Listenpreis`, `${fmtNum((end.value / vehicle.listPrice) * 100)} %`] as [string, string]] : []),
          ]} />
        </section>
      )}

      {costs && (
        <div className="mb-4 grid gap-4 lg:grid-cols-2">
          <section className="card min-w-0">
            <h2 className="font-semibold">Wirtschaftliche Kosten</h2>
            <p className="text-sm text-muted">Laufende Ausgaben im Zeitraum plus Wertverlust. Der Kaufpreis zählt nicht zusätzlich.</p>
            <Details items={[
              ['Laufende Ausgaben', `${unsure}${fmtEur(costs.running)}`],
              [lossLabel(a.loss), a.loss === undefined ? NA : sign(a.loss)],
              ['Zusammen', costs.economic === undefined ? NA : <strong>{unsure}{fmtEur(costs.economic)}</strong>],
              ['Effektiv pro km', costs.perKm.value === undefined ? costs.perKm.reason : `${unsure}${fmtNum(costs.perKm.value * 100)} ct`],
              ['Gefahren', a.driven === undefined ? NA : fmtKm(a.driven)],
            ]} />
          </section>
          <section className="card min-w-0">
            <h2 className="font-semibold">Zahlungen</h2>
            <p className="text-sm text-muted">Geflossenes Geld im selben Zeitraum. Nicht mit dem Wertverlust zusammenrechnen.</p>
            <Details items={[
              ['Kaufpreis', fmtEur(vehicle.purchasePrice)],
              ['Laufende Ausgaben', `${unsure}${fmtEur(costs.running)}`],
              ['Verkaufspreis', a.sold ? `− ${fmtEur(end!.value)}` : 'nicht verkauft'],
              ['Saldo', costs.payments === undefined ? NA : <strong>{unsure}{fmtEur(costs.payments)}</strong>],
            ]} />
            <p className="mt-2 text-xs text-muted">Finanzierungsraten kennt die App nicht. Als Ausgabe erfasste Tilgung würde doppelt zählen, Zinsen dagegen nicht.</p>
          </section>
          <div className="space-y-1 text-sm text-muted lg:col-span-2 empty:hidden">
            {costs.low && <p>Es fehlen Beträge oder Daten: Die Kosten sind mindestens so hoch wie angezeigt.</p>}
            {costs.high && <p>Ein Erlös oder sein Datum fehlt: Die Kosten können zu hoch sein.</p>}
            {costs.undated > 0 && <p>Nicht enthalten, weil ohne Datum: {costs.undated} Posten ({fmtEur(costs.undatedSum)}).</p>}
            {costs.outside.count > 0 && <p>Nicht enthalten, weil außerhalb des Zeitraums: {costs.outside.count} Posten ({fmtEur(costs.outside.sum)}).</p>}
          </div>
        </div>
      )}

      <ValueCharts analysis={a} plans={plans} />

      {end && !a.sold && vehicle.status !== 'Verkauft' && (
        <section className="card my-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Szenarien (Annahmen)</h2>
            <button className="btn no-print" onClick={() => setEditing(vehicle)}><Pencil size={15} /> Annahmen bearbeiten</button>
          </div>
          <p className="mt-1 text-sm text-muted">Fortschreibung der letzten Bewertung mit deinen Prozentsätzen. Keine Vorhersage.</p>
          {plans.length ? (
            <Details items={plans.map((s) => [
              `${s.label}: ${percent(s.percent)} pro Jahr`,
              `${fmtEur(s.values.at(-1)!.value)} in ${s.values.length - 1} ${s.values.length === 2 ? 'Jahr' : 'Jahren'}`,
            ])} />
          ) : (
            <p className="mt-2 text-sm">Noch keine Annahmen. Trage mindestens einen Prozentsatz und den Zeitraum ein.</p>
          )}
          {usable && (
            <button className="btn no-print mt-3 h-auto whitespace-normal text-left" onClick={() => {
              const next = { ...vehicle, valueReal: suggestion }
              // Ohne Zeitraum wird erst mit „Speichern“ geschrieben.
              if (vehicle.valueYears === undefined) return setEditing(next)
              if (vehicle.valueReal !== undefined && !window.confirm(`Die realistische Annahme (${percent(vehicle.valueReal)}) durch ${percent(suggestion)} ersetzen?`)) return
              void save('vehicle', next).catch((err) => window.alert((err as Error).message))
            }}>Bisherige Entwicklung ({percent(suggestion)}) als realistisch übernehmen</button>
          )}
        </section>
      )}

      <h2 className="mb-2 mt-4 text-lg font-semibold">Bewertungen</h2>
      <Crud
        table="valuations"
        items={[...valuations].sort((x, y) => y.date.localeCompare(x.date))}
        fields={valuationFields}
        noun="Bewertung"
        // Kein Kilometerstand vorab: Bei einer rückdatierten Bewertung wäre der heutige falsch.
        template={() => ({ date: asOf })}
        title={(v) => `Bewertung vom ${fmtDate(v.date)}`}
        empty="Noch keine Bewertung. Trage ein, was dein Fahrzeug nach eigener Einschätzung, einem Angebot oder Gutachten wert ist."
        collapsible
        summary={(v) => {
          const ignored = ignoredReason(v, vehicle, asOf)
          return (
            <>
              <p className="text-sm text-muted">{[v.market !== undefined && `Marktwert ${fmtEur(v.market)}`, v.dealer !== undefined && `Händler ${fmtEur(v.dealer)}`, v.private !== undefined && `Privat ${fmtEur(v.private)}`].filter(Boolean).join(' · ')}</p>
              {ignored && <p className="text-sm text-amber-300">Zählt nicht: {ignored}.</p>}
            </>
          )
        }}
        render={(v) => (
          <Details items={valuationFields.filter((f) => f.key !== 'date' && v[f.key] !== undefined).map((f) => [
            f.label.split(' (')[0],
            f.key === 'km' ? fmtKm(v.km) : f.type === 'number' ? fmtEur(Number(v[f.key])) : String(v[f.key]),
          ])} />
        )}
      />

      {editing && (
        <Modal title="Annahmen für die Szenarien" onClose={() => setEditing(undefined)}>
          <p className="mb-3 text-sm text-muted">Jedes Szenario ist freiwillig. Einen Verlust mit Minuszeichen eintragen.</p>
          <EntityForm fields={scenarioFields} initial={editing} onSubmit={async (v) => { await save('vehicle', v); setEditing(undefined) }} />
        </Modal>
      )}
    </>
  )
}
