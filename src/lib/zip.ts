/** Unkomprimiertes ZIP mit UTF-8-Namen, ohne zusätzliche Abhängigkeit. */
const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

export function crc32(bytes: Uint8Array) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Entfernt Pfade und Zeichen, die in Dateinamen stören, und kürzt sehr lange Namen. */
export function cleanName(name: string) {
  const clean = name.normalize('NFC').replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, '-').replace(/^[.\s-]+/, '').replace(/[.\s]+$/, '')
  if (!clean) return 'Dokument'
  const dot = clean.lastIndexOf('.')
  const ext = dot > 0 && clean.length - dot <= 10 ? clean.slice(dot) : ''
  return [...clean.slice(0, clean.length - ext.length)].slice(0, 100).join('') + ext
}

/** Macht bereinigte Namen eindeutig, ohne auf Groß- und Kleinschreibung zu achten. */
export function uniqueNames(names: string[]) {
  const used = new Set<string>()
  return names.map((raw) => {
    const name = cleanName(raw)
    const dot = name.lastIndexOf('.')
    const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
    let next = name
    for (let n = 2; used.has(next.toLowerCase()); n++) next = `${stem} (${n})${ext}`
    used.add(next.toLowerCase())
    return next
  })
}

export interface ZipEntry {
  name: string
  date: Date
  load: () => Promise<Uint8Array<ArrayBuffer>>
}

/** Liest die Dateien nacheinander und sammelt Blob-Teile. */
export async function buildZip(entries: ZipEntry[]): Promise<Blob> {
  if (entries.length > 0xffff) throw new Error('Zu viele Dateien für ein ZIP-Archiv.')
  const names = uniqueNames(entries.map((e) => e.name))
  const parts: BlobPart[] = []
  const directory: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  const record = (length: number, values: [number, number][]) => {
    const bytes = new Uint8Array(length)
    const view = new DataView(bytes.buffer)
    let at = 0
    for (const [size, value] of values) {
      if (size === 2) view.setUint16(at, value, true)
      else view.setUint32(at, value, true)
      at += size
    }
    return { bytes, at }
  }
  for (const [i, entry] of entries.entries()) {
    const data = await entry.load()
    const name = new TextEncoder().encode(names[i])
    const d = entry.date
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)
    const date = (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
    // Bit 11: Der Name ist UTF-8. Methode 0: gespeichert ohne Kompression.
    const common: [number, number][] = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, date], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]]
    const local = record(30 + name.length, [[4, 0x04034b50], ...common])
    local.bytes.set(name, local.at)
    const central = record(46 + name.length, [[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]])
    central.bytes.set(name, central.at)
    parts.push(local.bytes, new Blob([data]))
    directory.push(central.bytes)
    offset += local.bytes.length + data.length
    if (offset > 0xfffffff0) throw new Error('Das ZIP-Archiv wäre größer als 4 GB. Bitte weniger Dateien auswählen.')
  }
  const size = directory.reduce((a, b) => a + b.length, 0)
  const end = record(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, size], [4, offset], [2, 0]])
  return new Blob([...parts, ...directory, end.bytes], { type: 'application/zip' })
}
