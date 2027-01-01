/** Umrechnung zwischen Backup-Datei (Inhalt am Anhang) und Datenbank (Inhalt getrennt). */
import type { Attachment, FileLink, LinkTable } from '../../types'

export const linkIdsOf = (links: FileLink[]) => [...new Set(links.map((l) => l.id))]

/** Anhang, wie er im JSON-Backup und in Datenbanken der Versionen 1 und 2 steht. */
export interface RawAttachment {
  id: string
  entryId?: string
  links?: FileLink[]
  linkIds?: string[]
  dataUrl?: string
  /** Beim Export war kein Inhalt vorhanden. */
  missing?: boolean
  [key: string]: unknown
}

/**
 * Trennt Inhalt und Metadaten. Vorhandene `links` gelten; sonst wird `entryId` über `tableOf`
 * zugeordnet. Ohne Treffer bleibt die Datei ohne Verknüpfung erhalten.
 */
export function migrateAttachment(raw: RawAttachment, tableOf: (entryId: string) => LinkTable | undefined) {
  const { dataUrl, entryId, links: given, linkIds: _linkIds, missing, ...rest } = raw
  let links = given ?? []
  const table = !links.length && entryId ? tableOf(entryId) : undefined
  if (table) links = [{ table, id: entryId! }]
  const meta = { ...rest, links, linkIds: linkIdsOf(links) } as unknown as Attachment
  return { meta, dataUrl: missing ? undefined : dataUrl }
}

/** Schreibt den Anhang so ins Backup, dass auch ältere Felder gefüllt sind. */
export function backupAttachment(meta: Attachment, dataUrl: string | undefined) {
  // Noch nicht umgestellte Anhänge tragen Inhalt und Zuordnung selbst.
  const { linkIds: _linkIds, entryId, dataUrl: inline, ...rest } = meta as Attachment & { entryId?: string; dataUrl?: string }
  const content = dataUrl ?? inline
  return {
    ...rest,
    links: rest.links ?? [],
    entryId: rest.links?.[0]?.id ?? entryId ?? '',
    dataUrl: content ?? 'data:,',
    ...(content === undefined ? { missing: true } : {}),
  }
}
