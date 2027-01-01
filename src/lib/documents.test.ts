import { describe, expect, it } from 'vitest'
import { defaultSettings, defaultVehicle } from '../data/defaults'
import type { Data } from '../hooks/useData'
import type { Attachment, MaintenanceEntry } from '../types'
import { parseBackup, missingFiles, splitAttachments } from './backup'
import { backupAttachment, migrateAttachment } from './calc/attachments'
import { describeDoc, filterDocs, findOrphans, linkTargets, proposals, validity } from './calc/documents'
import { sheets, toCsv } from './export'
import { dataUrlBytes, detectType, fmtSize } from './files'
import { findInvoiceNumber, parseInvoice } from './invoice/parse'
import { buildZip, cleanName, crc32, uniqueNames } from './zip'

const base = { createdAt: '2026-05-01T10:00:00.000Z', updatedAt: '2026-05-01T10:00:00.000Z' }
const doc = (d: Partial<Attachment> = {}): Attachment => ({ ...base, id: 'd', name: 'beleg.pdf', mime: 'application/pdf', size: 10, links: [], linkIds: [], ...d })
const service: MaintenanceEntry = { ...base, id: 'w', title: 'Bremsflüssigkeit', category: 'Reparatur', date: '2026-03-02' }
const data: Data = {
  vehicle: defaultVehicle(), settings: defaultSettings(), maintenance: [service], tasks: [], expenses: [], tireChanges: [], measurements: [], wheelSets: [], brakes: [], care: [], modifications: [],
}
const linked = { links: [{ table: 'maintenance' as const, id: 'w' }], linkIds: ['w'] }

describe('Dateisignatur', () => {
  const bytes = (...parts: (number | string)[]) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : [p])))
  const heic = (brand: string, ...more: string[]) => bytes(0, 0, 0, 16 + more.length * 4, 'ftyp', brand, 0, 0, 0, 0, ...more)
  it('erkennt die unterstützten Arten am Inhalt', () => {
    expect(detectType(bytes('%PDF-1.7'))).toBe('pdf')
    expect(detectType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg')
    expect(detectType(bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a))).toBe('png')
    expect(detectType(heic('heic'))).toBe('heic')
    expect(detectType(heic('mif1', 'heic'))).toBe('heic')
  })
  it('lehnt anderes ab, auch AVIF', () => {
    expect(detectType(bytes('PK', 3, 4))).toBeUndefined()
    expect(detectType(bytes('GIF89a'))).toBeUndefined()
    expect(detectType(bytes())).toBeUndefined()
    expect(detectType(heic('mif1', 'avif'))).toBeUndefined()
    expect(detectType(heic('isom'))).toBeUndefined()
  })
  it('liest Inhalte aus Data-URLs und benennt Größen', () => {
    expect([...dataUrlBytes('data:application/pdf;base64,JVBERg==')]).toEqual([37, 80, 68, 70])
    expect([...dataUrlBytes('data:,')]).toEqual([])
    expect(fmtSize(512)).toBe('512 Byte')
    expect(fmtSize(3.5 * 1024 * 1024)).toBe('3,5 MB')
  })
})

describe('ZIP', () => {
  it('rechnet CRC32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
  it('bereinigt Namen und macht doppelte eindeutig', () => {
    expect(cleanName('../../etc/passwd')).toBe('etc-passwd')
    expect(cleanName('C:\\Ordner\\Beleg?.pdf')).toBe('C-Ordner-Beleg-.pdf')
    expect(cleanName(' .. ')).toBe('Dokument')
    expect(cleanName(`${'a'.repeat(300)}.pdf`)).toBe(`${'a'.repeat(100)}.pdf`)
    expect(uniqueNames(['a.pdf', 'A.pdf', 'a (2).pdf', 'a.pdf'])).toEqual(['a.pdf', 'A (2).pdf', 'a (2) (2).pdf', 'a (3).pdf'])
  })
  it('schreibt Einträge unkomprimiert mit UTF-8-Namen und Inhaltsverzeichnis', async () => {
    const content = new TextEncoder().encode('Hallo')
    const zip = new Uint8Array(await (await buildZip([{ name: 'Öl.txt', date: new Date(2026, 4, 1, 12, 30), load: async () => content }])).arrayBuffer())
    const view = new DataView(zip.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint16(6, true)).toBe(0x0800)
    expect(view.getUint16(8, true)).toBe(0)
    expect(view.getUint32(14, true)).toBe(crc32(content))
    expect(new TextDecoder().decode(zip.subarray(30, 37))).toBe('Öl.txt')
    expect(new TextDecoder().decode(zip.subarray(37, 42))).toBe('Hallo')
    const end = zip.length - 22
    expect(view.getUint32(end, true)).toBe(0x06054b50)
    expect(view.getUint16(end + 10, true)).toBe(1)
    expect(view.getUint32(view.getUint32(end + 16, true), true)).toBe(0x02014b50)
  })
})

describe('Anzeige, Filter und Verwaistes', () => {
  const targets = linkTargets(data)
  it('leitet Titel, Kategorie und Datum nur für die Anzeige ab', () => {
    const d = doc(linked)
    expect(describeDoc(d, targets)).toMatchObject({ title: 'Bremsflüssigkeit', category: 'Reparaturrechnung', date: '2026-03-02' })
    expect(d.title).toBeUndefined()
    expect(d.category).toBeUndefined()
    expect(describeDoc(doc({ ...linked, title: 'Eigen', category: 'Garantie', docDate: '2026-01-01' }), targets)).toMatchObject({ title: 'Eigen', category: 'Garantie', date: '2026-01-01' })
  })
  it('behandelt Verknüpfungen zu fehlenden Einträgen als unverknüpft', () => {
    const v = describeDoc(doc({ links: [{ table: 'care', id: 'weg' }] }), targets)
    expect(v).toMatchObject({ title: 'beleg', category: 'Sonstiges', links: [] })
    expect(v.date).toBeUndefined()
  })
  it('kennzeichnet ablaufende Dokumente mit mindestens 30 Tagen Vorlauf', () => {
    expect(validity('2026-12-31', '2027-01-01', 0)).toBe('Abgelaufen')
    expect(validity('2027-01-31', '2027-01-01', 0)).toBe('Läuft bald ab')
    expect(validity('2027-02-01', '2027-01-01', 0)).toBeUndefined()
    expect(validity('2027-02-01', '2027-01-01', 60)).toBe('Läuft bald ab')
    expect(validity(undefined, '2027-01-01', 30)).toBeUndefined()
  })
  it('filtert und sortiert', () => {
    const views = [
      doc({ id: '1', ...linked, size: 5 }),
      doc({ id: '2', title: 'Versicherungsschein', category: 'Versicherung', issuer: 'Muster AG', validUntil: '2027-01-10', docDate: '2026-07-01', size: 50 }),
      doc({ id: '3', title: 'Aufnahme', name: 'a.jpg', mime: 'image/jpeg', tags: 'schaden', size: 500 }),
    ].map((d) => describeDoc(d, targets))
    const ids = (f: Parameters<typeof filterDocs>[1]) => filterDocs(views, f, '2027-01-01', 30).map((v) => v.doc.id).join('')
    expect(ids({})).toBe('231')
    expect(ids({ sort: 'Titel A–Z' })).toBe('312')
    expect(ids({ sort: 'Größte zuerst' })).toBe('321')
    expect(ids({ query: 'muster versicherung' })).toBe('2')
    expect(ids({ query: 'wartung bremsfl' })).toBe('1')
    expect(ids({ query: 'schaden' })).toBe('3')
    expect(ids({ category: 'Reparaturrechnung' })).toBe('1')
    expect(ids({ type: 'Bild' })).toBe('3')
    expect(ids({ linked: 'ja' })).toBe('1')
    expect(ids({ linked: 'nein' })).toBe('23')
    expect(ids({ expiry: 'Läuft bald ab' })).toBe('2')
  })
  it('findet Metadaten ohne Inhalt und Inhalte ohne Metadaten', () => {
    const result = findOrphans([doc({ id: 'a' }), doc({ id: 'b' })], ['b', 'c'])
    expect(result.withoutContent.map((d) => d.id)).toEqual(['a'])
    expect(result.withoutMeta).toEqual(['c'])
  })
  it('wählt beim Auslesen gefüllte Felder nicht vor', () => {
    const rows = proposals({ issuer: 'Alt GmbH', amount: 10 }, { issuer: 'Neu GmbH', amount: 10, invoiceNumber: 'R-1', km: undefined })
    expect(rows.map((r) => [r.key, r.checked, r.current])).toEqual([['issuer', false, 'Alt GmbH'], ['invoiceNumber', true, undefined]])
  })
  it('exportiert die Tabelle „Dokumente“ ohne Inhalte', () => {
    const csv = toCsv(sheets({ ...data, attachments: [doc({ ...linked, amount: 12.5 })] }).find((s) => s.name === 'Dokumente')!)
    expect(csv).toContain('"Bremsflüssigkeit";"Reparaturrechnung"')
    expect(csv).toContain('"Wartung: Bremsflüssigkeit · 02.03.2026"')
    expect(csv).not.toContain('data:')
  })
})

describe('Backup alt und neu', () => {
  const file = (content: object) => JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '2027-01-01T00:00:00.000Z', data: content })
  const old = { ...base, name: 'alt.pdf', mime: 'application/pdf', size: 4, dataUrl: 'data:application/pdf;base64,JVBERg==' }
  const record = { ...base, title: 'x', category: 'Sonstiges' }

  it('ordnet entryId alter Dateien der richtigen Tabelle zu, auch bei gelöschten Datensätzen', () => {
    const parsed = parseBackup(file({
      maintenance: [{ ...record, id: 'w', deletedAt: base.createdAt }],
      modifications: [{ ...base, id: 'm', title: 'x', category: 'Optik', status: 'Verbaut' }],
      attachments: [{ ...old, id: '1', entryId: 'w' }, { ...old, id: '2', entryId: 'm' }, { ...old, id: '3', entryId: 'weg' }],
    }))
    const { attachments, files } = splitAttachments(parsed.data)
    expect(attachments.map((a) => a.links)).toEqual([[{ table: 'maintenance', id: 'w' }], [{ table: 'modifications', id: 'm' }], []])
    expect(attachments.map((a) => a.linkIds)).toEqual([['w'], ['m'], []])
    expect(attachments.every((a) => !('dataUrl' in a) && !('entryId' in a))).toBe(true)
    expect(files).toEqual(['1', '2', '3'].map((id) => ({ id, dataUrl: old.dataUrl })))
  })
  it('läuft im Rundlauf ohne Verlust', () => {
    const meta = doc({ id: '1', title: 'T', amount: 3, links: [{ table: 'expenses', id: 'e' }, { table: 'vehicle', id: 'vehicle' }], linkIds: ['e', 'vehicle'] })
    const exported = backupAttachment(meta, old.dataUrl)
    expect(exported).toMatchObject({ entryId: 'e', dataUrl: old.dataUrl })
    expect(exported).not.toHaveProperty('linkIds')
    const { attachments, files } = splitAttachments(parseBackup(file({ attachments: [exported] })).data)
    expect(attachments[0]).toEqual(meta)
    expect(files).toEqual([{ id: '1', dataUrl: old.dataUrl }])
    expect(backupAttachment(doc(), old.dataUrl).entryId).toBe('')
  })
  it('sichert auch Anhänge ohne Inhalt und meldet sie', () => {
    const parsed = parseBackup(file({ attachments: [backupAttachment(doc(), undefined)] }))
    expect(missingFiles(parsed)).toEqual(['beleg.pdf'])
    const { attachments, files } = splitAttachments(parsed.data)
    expect(attachments).toHaveLength(1)
    expect(files).toEqual([])
  })
  it('sichert noch nicht umgestellte Anhänge mit Inhalt und Zuordnung', () => {
    const legacy = { ...base, id: '1', name: 'alt.pdf', mime: 'application/pdf', size: 4, entryId: 'w', dataUrl: old.dataUrl }
    const exported = backupAttachment(legacy as unknown as Attachment, undefined)
    expect(exported).toMatchObject({ entryId: 'w', dataUrl: old.dataUrl, links: [] })
    expect(exported).not.toHaveProperty('missing')
  })
  it('behält vorhandene links, auch wenn zusätzlich entryId da ist', () => {
    const links = [{ table: 'care' as const, id: 'c' }]
    expect(migrateAttachment({ id: '1', entryId: 'w', links }, () => 'maintenance').meta.links).toEqual(links)
  })
})

describe('Rechnungsnummer', () => {
  it.each([
    ['Rechnungsnummer: RE-2030-0042', 'RE-2030-0042'],
    ['Rechnung Nr. 471100', '471100'],
    ['Rechnungs-Nr.: 12/345', '12/345'],
    ['RECHNUNGSNR 99887', '99887'],
    ['Beleg-Nr # A123', 'A123'],
    ['Invoice No: INV-7', 'INV-7'],
  ])('liest „%s“', (text, number) => {
    expect(findInvoiceNumber(`Musterwerkstatt\n${text}\nSumme 10,00`)).toBe(number)
  })
  it.each(['Rechnungsdatum: 01.02.2030', 'Rechnungsnummer Datum', 'Rechnung Nr. 01.02.2030', 'Rechnung vom Montag 4711', 'Kundennummer 4711', 'Rechnungsbetrag 119,00'])('erfindet nichts bei „%s“', (text) => {
    expect(findInvoiceNumber(text)).toBeUndefined()
  })
  it('gehört nicht zu den Werten eines Wartungseintrags', () => {
    expect(parseInvoice('Rechnungsnummer: 4711')).not.toHaveProperty('invoiceNumber')
  })
})
