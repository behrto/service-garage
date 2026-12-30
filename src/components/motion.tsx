/** Bewegungen wie in Findash: hochlaufende Zahlen und hineinrutschende Reiterinhalte. */
import NumberFlow from '@number-flow/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/** „1.083 €“, „12,5 ct“, „25.800 km“: ein Vorsatz, genau eine Zahl, ein Nachsatz. */
const NUMBER_PATTERN = /^(\D*?)(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?)(\D*)$/

/**
 * Bleibt normaler Text, bis sich die Zahl ändert, und läuft dann zum neuen Wert.
 * `onMount` zählt schon beim Erscheinen hoch, gedacht für die eine wichtige Zahl der Seite.
 * Alles, was keine einzelne Zahl ist, wird unverändert angezeigt.
 */
export function AnimatedValue({ value, onMount = false }: { value: ReactNode; onMount?: boolean }) {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value) : ''
  const match = NUMBER_PATTERN.exec(text)
  if (!match) return value
  const [, prefix, digits, suffix] = match
  const decimals = digits.includes(',') ? digits.length - digits.indexOf(',') - 1 : 0
  return <FlowingNumber text={text} prefix={prefix} suffix={suffix} decimals={decimals} number={Number(digits.replace(/\./g, '').replace(',', '.'))} onMount={onMount} />
}

function FlowingNumber({ text, prefix, suffix, decimals, number, onMount }: { text: string; prefix: string; suffix: string; decimals: number; number: number; onMount: boolean }) {
  const initial = useRef(number)
  const [active, setActive] = useState(onMount)
  const [shown, setShown] = useState(onMount ? 0 : number)

  useEffect(() => {
    if (!active) {
      if (number === initial.current) return
      setShown(initial.current)
      setActive(true)
      return
    }
    const id = requestAnimationFrame(() => setShown(number))
    return () => cancelAnimationFrame(id)
  }, [active, number])

  if (!active) return text
  return <NumberFlow value={shown} locales="de-DE" prefix={prefix} suffix={suffix} format={{ minimumFractionDigits: decimals, maximumFractionDigits: decimals }} isolate willChange />
}

/** Lässt den Inhalt beim Reiterwechsel von der passenden Seite hereinrutschen. */
export function SlideSwitch({ index, children }: { index: number; children: ReactNode }) {
  const [state, setState] = useState({ index, direction: '' })
  if (state.index !== index) setState({ index, direction: index > state.index ? 'vx-enter-right' : 'vx-enter-left' })
  return (
    <div key={state.index} className={state.direction}>
      {children}
    </div>
  )
}
