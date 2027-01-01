/** Schnittstelle zu einem Cloud-Speicher. */
export interface Listing {
  /** Stand je Gerät; `rev` ändert sich mit dem Inhalt. */
  states: Map<string, string>
  /** IDs der vorhandenen Dateiinhalte. */
  contents: Set<string>
}

export interface Provider {
  /** Findet oder legt den Ordner an. `moved`: Der bisherige ist nicht erreichbar. */
  open(known: string | undefined): Promise<{ folderId: string; moved: boolean }>
  list(): Promise<Listing>
  readState(device: string): Promise<string>
  /** Liefert den neuen Stand (`rev`). */
  writeState(device: string, text: string): Promise<string>
  removeState(device: string): Promise<void>
  readContent(id: string): Promise<string>
  writeContent(id: string, dataUrl: string): Promise<void>
  /** Löscht alle Dateien, die die App abgelegt hat. */
  clear(): Promise<void>
}

export type ErrorKind = 'auth' | 'full' | 'retry' | 'fatal'

export class SyncError extends Error {
  kind: ErrorKind
  constructor(kind: ErrorKind, message: string) {
    super(message)
    this.kind = kind
  }
}
