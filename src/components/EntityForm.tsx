import { Fragment, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import type { Field } from '../features/fields'
import { EDITING_LOCK } from '../lib/sync/status'

type Values = Record<string, string | boolean | string[]>

/** Solange ein Formular bearbeitet wird, übernimmt der Abgleich nichts, auch aus anderen Tabs. */
function useEditingLock(active: boolean) {
  useEffect(() => {
    if (!active || !navigator.locks) return
    let release = () => {}
    const held = new Promise<void>((resolve) => { release = resolve })
    void navigator.locks.request(EDITING_LOCK, { mode: 'shared' }, () => held)
    return release
  }, [active])
}

/** Formular aus Feldbeschreibungen. Nicht angezeigte Werte (z. B. id) bleiben erhalten. */
export function EntityForm<T extends object>({ fields, initial, onSubmit, submitLabel = 'Speichern', passive = false }: {
  fields: Field<T>[]
  initial: Partial<T>
  onSubmit: (value: T) => unknown
  submitLabel?: string
  /** Dauerhaft sichtbares Formular: zählt erst als in Bearbeitung, wenn etwas geändert wurde. */
  passive?: boolean
}) {
  const uid = useId()
  const [values, setValues] = useState<Values>(() =>
    Object.fromEntries(
      fields.map((f) => {
        const v = (initial as Record<string, unknown>)[f.key]
        if (f.type === 'multiselect') return [f.key, Array.isArray(v) ? v : []]
        return [f.key, f.type === 'checkbox' ? Boolean(v) : v === undefined ? '' : String(v)]
      }),
    ),
  )
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  useEditingLock(dirty || !passive)
  const set = (key: string, v: Values[string]) => {
    setDirty(true)
    setValues((old) => ({ ...old, [key]: v }))
  }
  const visible = fields.filter((f) => !f.show || f.show(values))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const result = { ...initial } as Record<string, unknown>
    for (const f of fields) {
      const v = values[f.key]
      const hidden = !visible.includes(f)
      if (f.type === 'checkbox') result[f.key] = Boolean(v)
      else if (f.type === 'multiselect' && !hidden) result[f.key] = v
      else if (hidden || String(v).trim() === '') delete result[f.key]
      else result[f.key] = f.type === 'number' ? Number(v) : String(v).trim()
    }
    setBusy(true)
    try {
      await onSubmit(result as T)
      setDirty(false)
    } catch (err) {
      window.alert(`Speichern fehlgeschlagen: ${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      {visible.map((f, i) => {
        const id = `${uid}-${f.key}`
        const common = { id, className: 'input', required: f.required, value: values[f.key] as string }
        const withSection = (node: ReactNode) => f.section && f.section !== visible[i - 1]?.section ? (
          <Fragment key={f.key}>
            <h3 className="mt-2 border-b border-line pb-1 text-sm font-semibold sm:col-span-2">{f.section}</h3>
            {node}
          </Fragment>
        ) : node
        if (f.type === 'multiselect') {
          const chosen = values[f.key] as string[]
          return withSection(
            <fieldset key={f.key} className="min-w-0 sm:col-span-2">
              <legend className="mb-1 text-xs font-medium text-muted">{f.label}</legend>
              {!f.options?.length && <p className="text-sm text-muted">{f.placeholder ?? 'Keine Auswahl vorhanden.'}</p>}
              <div className="max-h-44 overflow-y-auto">
                {f.options?.map((o) => {
                  const { value, label } = typeof o === 'string' ? { value: o, label: o } : o
                  return (
                    <label key={value} className="flex min-h-11 items-center gap-2 break-words text-sm sm:min-h-8">
                      <input type="checkbox" className="size-4 shrink-0 accent-(--accent)" checked={chosen.includes(value)}
                        onChange={(e) => set(f.key, e.target.checked ? [...chosen, value] : chosen.filter((x) => x !== value))} />
                      <span className="min-w-0">{label}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>,
          )
        }
        if (f.type === 'checkbox')
          return withSection(
            <label key={f.key} className="flex items-center gap-2 self-end py-2 text-sm">
              <input type="checkbox" className="size-4 accent-(--accent)" checked={values[f.key] as boolean} onChange={(e) => set(f.key, e.target.checked)} />
              {f.label}
            </label>
          )
        return withSection(
          <div key={f.key} className={f.type === 'textarea' ? 'min-w-0 sm:col-span-2' : 'min-w-0'}>
            <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">{f.label}{f.required && ' *'}</label>
            {f.type === 'textarea' ? (
              <textarea {...common} rows={2} onChange={(e) => set(f.key, e.target.value)} />
            ) : f.type === 'select' ? (
              <select {...common} onChange={(e) => set(f.key, e.target.value)}>
                <option value="">– bitte wählen –</option>
                {f.options?.map((o) => {
                  const { value, label } = typeof o === 'string' ? { value: o, label: o } : o
                  return <option key={value} value={value}>{label}</option>
                })}
              </select>
            ) : (
              <>
                <input {...common} type={f.type ?? 'text'} step={f.type === 'number' ? 'any' : undefined} min={f.type === 'number' ? f.min ?? 0 : undefined}
                  placeholder={f.placeholder} list={f.suggestions ? `${id}-list` : undefined} onChange={(e) => set(f.key, e.target.value)} />
                {f.suggestions && <datalist id={`${id}-list`}>{f.suggestions.map((s) => <option key={s} value={s} />)}</datalist>}
              </>
            )}
          </div>
        )
      })}
      <div className="flex justify-end sm:col-span-2">
        <button className="btn btn-primary" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  )
}
