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
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className={`size-11 cursor-pointer rounded-full border border-line bg-transparent ${custom ? ring : ''}`} />
        Eigene
      </label>
    </div>
  )
}
