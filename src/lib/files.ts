/** Dateiarten, Inhalte und Größen. */
export type FileType = 'pdf' | 'jpeg' | 'png' | 'heic'

const HEIC_BRANDS = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']

/** Erkennt die Art an der Dateisignatur, nicht am Namen. */
export function detectType(bytes: Uint8Array): FileType | undefined {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  // Vor „%PDF-“ dürfen laut Praxis noch einige Bytes stehen.
  if (text(0, 1024).includes('%PDF-')) return 'pdf'
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => bytes[i] === b)) return 'png'
  if (text(4, 8) === 'ftyp') {
    const size = Math.min(bytes.length, bytes[3] || 12)
    const brands = [text(8, 12)]
    for (let at = 16; at + 4 <= size; at += 4) brands.push(text(at, at + 4))
    // AVIF nutzt denselben Aufbau und wird nicht unterstützt.
    if (!brands.includes('avif') && brands.some((b) => HEIC_BRANDS.includes(b))) return 'heic'
  }
}

export const mimeOf = (type: FileType) => (type === 'pdf' ? 'application/pdf' : `image/${type}`)

export function dataUrlBytes(dataUrl: string): Uint8Array<ArrayBuffer> {
  const comma = dataUrl.indexOf(',')
  const body = dataUrl.slice(comma + 1)
  if (!dataUrl.slice(0, comma).endsWith(';base64')) return new TextEncoder().encode(decodeURIComponent(body))
  const binary = atob(body)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export const readDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

export function fmtSize(bytes: number) {
  const units = ['Byte', 'KB', 'MB', 'GB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(Math.max(1, bytes)) / Math.log(1024)))
  return `${(bytes / 1024 ** i).toLocaleString('de-DE', { maximumFractionDigits: i > 1 ? 1 : 0 })} ${units[i]}`
}
