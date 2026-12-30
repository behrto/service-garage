export const ACCENTS = [
  { name: 'RS-Rot', value: '#e1141e' },
  { name: 'Blau', value: '#2f7cf6' },
  { name: 'Grün', value: '#1fa971' },
  { name: 'Orange', value: '#f2711c' },
  { name: 'Violett', value: '#8b5cf6' },
]

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function applyAccent(hex: string) {
  const root = document.documentElement.style
  const l = luminance(hex)
  root.setProperty('--accent', hex)
  // Schwarze oder weiße Schrift, je nachdem was besser lesbar ist.
  root.setProperty('--accent-fg', (l + 0.05) / 0.05 > 1.05 / (l + 0.05) * 1.25 ? '#0b0c0f' : '#ffffff')
  // Sehr dunkle Akzente für Text auf dunklem Grund aufhellen.
  root.setProperty('--accent-text', `color-mix(in oklab, ${hex} ${l < 0.08 ? 45 : 75}%, white)`)
}
