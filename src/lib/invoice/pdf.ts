/** Fasst JPEG-Seiten zu einem PDF zusammen. Die Bilder werden unverändert eingebettet. */
export interface PdfPage {
  jpeg: Uint8Array
  width: number
  height: number
}

const A4_WIDTH = 595

export function buildPdf(pages: PdfPage[]): Uint8Array<ArrayBuffer> {
  const encode = (s: string) => new TextEncoder().encode(s)
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const add = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? encode(data) : data
    chunks.push(bytes)
    length += bytes.length
  }
  const object = (id: number, dictionary: string, stream?: Uint8Array) => {
    offsets[id] = length
    add(`${id} 0 obj\n${dictionary}\n`)
    if (stream) {
      add('stream\n')
      add(stream)
      add('\nendstream\n')
    }
    add('endobj\n')
  }

  add('%PDF-1.4\n')
  object(1, '<< /Type /Catalog /Pages 2 0 R >>')
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`)
  pages.forEach(({ jpeg, width, height }, i) => {
    const id = 3 + i * 3
    const pageHeight = Math.round((A4_WIDTH * height) / width)
    const draw = encode(`q ${A4_WIDTH} 0 0 ${pageHeight} 0 0 cm /Im Do Q`)
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_WIDTH} ${pageHeight}] /Resources << /XObject << /Im ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`)
    object(id + 1, `<< /Length ${draw.length} >>`, draw)
    object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg)
  })

  const xref = length
  add(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for (let id = 1; id < offsets.length; id++) add(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  add(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  const pdf = new Uint8Array(length)
  let at = 0
  for (const chunk of chunks) {
    pdf.set(chunk, at)
    at += chunk.length
  }
  return pdf
}

/** „Ölwechsel_2030-01-31.pdf“, ohne Zeichen, die in Dateinamen stören. */
export const scanName = (title: string | undefined, date: string | undefined) =>
  `${[title?.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Scan', date].filter(Boolean).join('_')}.pdf`
