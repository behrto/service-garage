import { AlertTriangle, CheckCircle2, CircleDashed, Clock, HelpCircle, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { STATUS_LABEL, type TaskStatus } from '../lib/calc/tasks'
import { AnimatedValue } from './motion'

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0 break-words">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {children}
    </header>
  )
}

export function Stat({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-wider text-muted">
        {label}
        <span className="text-accent-text">{icon}</span>
      </div>
      <div className="mt-2 text-xl font-semibold sm:text-2xl"><AnimatedValue value={value} /></div>
      {hint && <div className="mt-1 text-sm text-muted">{hint}</div>}
    </div>
  )
}

const STATUS = {
  overdue: [AlertTriangle, 'border-red-400/50 bg-red-500/15 text-red-300'],
  soon: [Clock, 'border-amber-400/50 bg-amber-500/15 text-amber-300'],
  ok: [CheckCircle2, 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'],
  never: [CircleDashed, 'border-sky-400/40 bg-sky-500/10 text-sky-300'],
  open: [HelpCircle, 'border-line bg-raised text-muted'],
} as const

export function StatusBadge({ status }: { status: TaskStatus }) {
  const [Icon, cls] = STATUS[status]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      <Icon size={13} /> {STATUS_LABEL[status]}
    </span>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto max-h-[90dvh] w-[min(42rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface p-5 text-zinc-100 backdrop:bg-black/70">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="min-w-0 break-words text-lg font-semibold">{title}</h2>
        <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Schließen"><X size={16} /></button>
      </div>
      {children}
    </dialog>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly T[]; value: T; onChange: (t: T) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pill, setPill] = useState<{ width: number; height: number; transform: string }>()
  // Die farbige Fläche liegt hinter dem gewählten Reiter und gleitet beim Wechsel dorthin.
  useLayoutEffect(() => {
    const box = ref.current!
    const measure = () => {
      const active = box.querySelector<HTMLElement>('[aria-pressed="true"]')
      if (active) setPill({ width: active.offsetWidth, height: active.offsetHeight, transform: `translate(${active.offsetLeft}px, ${active.offsetTop}px)` })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [value])
  return (
    <div ref={ref} className="no-print relative mb-4 grid grid-cols-2 gap-1 rounded-xl border border-line bg-surface p-1 sm:flex">
      {pill && <span aria-hidden="true" className="tab-pill pointer-events-none absolute left-0 top-0 rounded-lg bg-accent transition-all duration-200 ease-out" style={pill} />}
      {tabs.map((t) => (
        <button key={t} aria-pressed={t === value} onClick={() => onChange(t)} className={`relative cursor-pointer whitespace-nowrap rounded-lg px-4 py-1.5 max-sm:min-h-11 text-sm font-medium transition-colors duration-200 ${t === value ? 'text-accent-fg' : 'text-muted hover:text-zinc-100'}`}>
          {t}
        </button>
      ))}
    </div>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="card text-sm text-muted">{children}</p>

export function Details({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm md:grid-cols-3">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted">{k}</dt>
          <dd className="break-words">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
