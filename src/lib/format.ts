export const NA = 'nicht dokumentiert'

const num = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 })
const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' })

export const fmtNum = (n?: number) => (n === undefined ? NA : num.format(n))
export const fmtKm = (n?: number) => (n === undefined ? NA : `${num.format(n)} km`)
export const fmtEur = (n?: number) => (n === undefined ? NA : eur.format(n))
export const fmtDate = (iso?: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : NA)

/** Heutiges Datum in lokaler Zeit als JJJJ-MM-TT. */
export function today(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function addMonths(iso: string, months: number) {
  const [y, m, d] = iso.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10)
}

export const addDays = (iso: string, days: number) => new Date(Date.parse(iso) + days * 864e5).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5)
