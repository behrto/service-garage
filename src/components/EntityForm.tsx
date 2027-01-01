import { useId, useState, type FormEvent } from 'react'
import type { Field } from '../features/fields'

type Values = Record<string, string | boolean>

/** Formular aus Feldbeschreibungen. Nicht angezeigte Werte (z. B. id) bleiben erhalten. */
export function EntityForm<T extends object>({ fields, initial, onSubmit, submitLabel = 'Speichern' }: {
  fields: Field<T>[]
  initial: Partial<T>
  onSubmit: (value: T) => unknown
  submitLabel?: string
}) {
  const uid = useId()
  const [values, setValues] = useState<Values>(() =>
    Object.fromEntries(
      fields.map((f) => {
        const v = (initial as Record<string, unknown>)[f.key]
        return [f.key, f.type === 'checkbox' ? Boolean(v) : v === undefined ? '' : String(v)]
      }),
    ),
  )
  const [busy, setBusy] = useState(false)
  const set = (key: string, v: string | boolean) => setValues((old) => ({ ...old, [key]: v }))
  const visible = fields.filter((f) => !f.show || f.show(values))

  async function submit(e: FormEvent) {
    e.preventDefault()
    const result = { ...initial } as Record<string, unknown>
    for (const f of fields) {
      const v = values[f.key]
      const hidden = !visible.includes(f)
      if (f.type === 'checkbox') result[f.key] = Boolean(v)
      else if (hidden || String(v).trim() === '') delete result[f.key]
      else result[f.key] = f.type === 'number' ? Number(v) : String(v).trim()
    }
    setBusy(true)
    try {
      await onSubmit(result as T)
    } catch (err) {
      window.alert(`Speichern fehlgeschlagen: ${(err as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      {visible.map((f) => {
        const id = `${uid}-${f.key}`
        const common = { id, className: 'input', required: f.required, value: values[f.key] as string }
        if (f.type === 'checkbox')
          return (
            <label key={f.key} className="flex items-center gap-2 self-end py-2 text-sm">
              <input type="checkbox" className="size-4 accent-(--accent)" checked={values[f.key] as boolean} onChange={(e) => set(f.key, e.target.checked)} />
              {f.label}
            </label>
          )
        return (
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
