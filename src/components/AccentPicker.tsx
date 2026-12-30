import { Check } from 'lucide-react'
import { ACCENTS } from '../lib/theme'

export function AccentPicker({ value, onChange }: { value: string; onChange: (hex: string) => void }) {
  const custom = !ACCENTS.some((a) => a.value === value)
  const ring = 'ring-2 ring-white ring-offset-2 ring-offset-surface'
  return (
    <div className="flex flex-wrap gap-4">
      {ACCENTS.map((a) => (
        <button key={a.value} type="button" onClick={() => onChange(a.value)} aria-pressed={value === a.value} className="flex cursor-pointer flex-col items-center gap-2 text-xs">
          <span className={`grid size-11 place-items-center rounded-full ${value === a.value ? ring : ''}`} style={{ background: a.value }}>
            {value === a.value && <Check size={18} className="text-white" />}
          </span>
          {a.name}
        </button>
      ))}
      <label className="flex cursor-pointer flex-col items-center gap-2 text-xs">
        {/* Sieht aus wie die anderen Kreise; das eigentliche Farbfeld liegt unsichtbar darüber. */}
        <span className={`relative grid size-11 place-items-center rounded-full ${custom ? ring : ''}`} style={{ background: custom ? value : 'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)' }}>
          {custom && <Check size={18} className="text-white" />}
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Eigene Farbe wählen" className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </span>
        Eigene
      </label>
    </div>
  )
}
