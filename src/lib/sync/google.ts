/** Google Drive mit dem Scope `drive.file`: nur Dateien, die diese App selbst angelegt hat. */
import { SyncError, type Listing, type Provider } from './provider'

const CLIENT_ID: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const SCRIPT = 'https://accounts.google.com/gsi/client'
const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FOLDER = 'application/vnd.google-apps.folder'

interface TokenResponse { access_token?: string; expires_in?: number | string; error?: string }
interface Oauth2 {
  initTokenClient(config: {
    client_id: string
    scope: string
    callback: (response: TokenResponse) => void
    error_callback: (error: { type: string }) => void
  }): { requestAccessToken(options?: { prompt?: string }): void }
  hasGrantedAllScopes(response: TokenResponse, scope: string): boolean
  revoke(token: string, done: () => void): void
}
const oauth = () => (window as unknown as { google?: { accounts?: { oauth2?: Oauth2 } } }).google?.accounts?.oauth2

/** Nur im Arbeitsspeicher, nie gespeichert oder protokolliert. */
let token: { value: string; expires: number } | undefined
let loading: Promise<void> | undefined

export const hasToken = () => Boolean(token && token.expires > Date.now() + 30_000)

/** Das Skript von Google wird erst nach einem Klick geladen. */
function loadScript() {
  if (oauth()) return Promise.resolve()
  loading ??= new Promise<void>((resolve, reject) => {
    const script = Object.assign(document.createElement('script'), { src: SCRIPT, async: true })
    script.onload = () => resolve()
    script.onerror = () => {
      loading = undefined
      script.remove()
      reject(new SyncError('retry', 'Die Anmeldung von Google konnte nicht geladen werden. Besteht eine Internetverbindung?'))
    }
    document.head.append(script)
  })
  return loading
}

function request(api: Oauth2) {
  return new Promise<void>((resolve, reject) => {
    const client = api.initTokenClient({
      client_id: CLIENT_ID!,
      scope: SCOPE,
      callback: (response) => {
        if (!response.access_token) return reject(new SyncError('auth', 'Die Anmeldung wurde nicht abgeschlossen.'))
        if (!api.hasGrantedAllScopes(response, SCOPE)) return reject(new SyncError('auth', 'Der Zugriff auf Google Drive wurde nicht erlaubt.'))
        token = { value: response.access_token, expires: Date.now() + Number(response.expires_in ?? 3600) * 1000 }
        resolve()
      },
      error_callback: (error) => reject(new SyncError('auth', error.type === 'popup_failed_to_open'
        ? 'Das Anmeldefenster wurde blockiert. Bitte noch einmal antippen.'
        : 'Die Anmeldung wurde abgebrochen.')),
    })
    client.requestAccessToken({ prompt: '' })
  })
}

/** Muss direkt aus einem Klick aufgerufen werden, sonst blockiert der Browser das Fenster. */
export function signIn(): Promise<void> {
  if (!CLIENT_ID) return Promise.reject(new SyncError('fatal', 'Google Drive ist in dieser Version nicht eingerichtet.'))
  const api = oauth()
  // Ist das Skript schon da, ohne Umweg öffnen: Safari verlangt das.
  return api ? request(api) : loadScript().then(() => request(oauth()!))
}

export async function revoke() {
  const value = token?.value
  token = undefined
  if (value) await new Promise<void>((done) => oauth()!.revoke(value, () => done()))
}

export const forgetToken = () => { token = undefined }

async function call(url: string, init: RequestInit = {}) {
  if (!hasToken()) throw new SyncError('auth', 'Bitte erneut bei Google anmelden.')
  let response: Response
  try {
    response = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token!.value}` }, cache: 'no-store' })
  } catch {
    throw new SyncError('retry', 'Keine Verbindung zu Google Drive.')
  }
  if (response.ok) return response
  const reason: string = await response.json().then((b) => b?.error?.errors?.[0]?.reason ?? '', () => '')
  if (response.status === 401) {
    token = undefined
    throw new SyncError('auth', 'Bitte erneut bei Google anmelden.')
  }
  if (reason === 'storageQuotaExceeded') throw new SyncError('full', 'Der Speicher in Google Drive ist voll. Bitte Platz schaffen, dann erneut abgleichen.')
  if (response.status === 429 || response.status >= 500 || response.status === 404 || /rateLimit/i.test(reason)) {
    throw new SyncError('retry', `Google Drive ist gerade nicht erreichbar (${response.status}).`)
  }
  throw new SyncError('fatal', `Google Drive hat die Anfrage abgelehnt (${response.status}${reason ? `, ${reason}` : ''}).`)
}

interface DriveFile { id: string; appProperties?: Record<string, string>; md5Checksum?: string; modifiedTime?: string; createdTime?: string }
const FIELDS = 'id,appProperties,md5Checksum,modifiedTime,createdTime'

const has = (key: string, value: string) => `appProperties has { key='${key}' and value='${value}' }`

async function search(query: string) {
  const out: DriveFile[] = []
  let pageToken: string | undefined
  do {
    const params = new URLSearchParams({ q: `${query} and trashed=false`, fields: `nextPageToken,files(${FIELDS})`, pageSize: '100', spaces: 'drive' })
    if (pageToken) params.set('pageToken', pageToken)
    const page: { files?: DriveFile[]; nextPageToken?: string } = await (await call(`${API}?${params}`)).json()
    out.push(...(page.files ?? []))
    pageToken = page.nextPageToken
  } while (pageToken)
  return out
}

const json = (body: unknown) => ({ headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(body) })
const created = (a: DriveFile, b: DriveFile) => (a.createdTime ?? '').localeCompare(b.createdTime ?? '') || a.id.localeCompare(b.id)

/** Den ältesten Ordner wiederverwenden, auch wenn zwei Geräte gleichzeitig einen angelegt haben. */
async function folder(kind: 'root' | 'files', name: string, parent?: string) {
  const query = `mimeType='${FOLDER}' and ${has('sg', kind)}`
  let found = (await search(query)).sort(created)
  if (!found.length) {
    const mine: DriveFile = await (await call(`${API}?fields=${FIELDS}`, { method: 'POST', ...json({ name, mimeType: FOLDER, appProperties: { sg: kind }, ...(parent ? { parents: [parent] } : {}) }) })).json()
    found = (await search(query)).sort(created)
    if (!found.length) found = [mine]
    // Der eben angelegte, noch leere Doppelgänger kann in den Papierkorb.
    else if (found[0].id !== mine.id) await call(`${API}/${mine.id}`, { method: 'PATCH', ...json({ trashed: true }) })
  }
  return found
}

/** Hochladen in zwei Schritten, ohne die Größenbegrenzung einfacher Uploads. */
async function upload(id: string | undefined, metadata: object, body: Blob) {
  const start = await call(`${id ? `${UPLOAD}/${id}` : UPLOAD}?uploadType=resumable&fields=${FIELDS}`, { method: id ? 'PATCH' : 'POST', ...json(id ? {} : metadata) })
  const target = start.headers.get('Location')
  if (!target) throw new SyncError('retry', 'Google Drive hat das Hochladen nicht angenommen.')
  return (await call(target, { method: 'PUT', headers: { 'Content-Type': body.type }, body })).json() as Promise<DriveFile>
}

const revOf = (f: DriveFile) => `${f.id}:${f.md5Checksum ?? f.modifiedTime}`
const media = (id: string) => call(`${API}/${id}?alt=media`)

export function driveProvider(): Provider {
  const states = new Map<string, string>()
  const contents = new Map<string, string>()
  let root: string | undefined
  let filesFolder: string | undefined

  const list = async (): Promise<Listing> => {
    const found = await search(`(${has('sg', 'state')} or ${has('sg', 'content')})`)
    states.clear()
    contents.clear()
    const revs = new Map<string, string>()
    // Nach einem abgebrochenen Hochladen kann es eine Datei doppelt geben: die neueste zählt.
    for (const f of found.sort((a, b) => (a.modifiedTime ?? '').localeCompare(b.modifiedTime ?? ''))) {
      const { sg, device, file } = f.appProperties ?? {}
      if (sg === 'state' && device) {
        states.set(device, f.id)
        revs.set(device, revOf(f))
      }
      if (sg === 'content' && file) contents.set(file, f.id)
    }
    return { states: revs, contents: new Set(contents.keys()) }
  }

  const idFor = (map: Map<string, string>, key: string) => {
    const id = map.get(key)
    if (!id) throw new SyncError('retry', 'Eine Datei in Google Drive ist nicht mehr vorhanden.')
    return id
  }

  return {
    async open(known) {
      const found = await folder('root', 'Service Garage')
      root = found[0].id
      filesFolder = undefined
      return { folderId: root, moved: Boolean(known) && !found.some((f) => f.id === known) }
    },
    list,
    readState: async (device) => (await media(idFor(states, device))).text(),
    async writeState(device, text) {
      const file = await upload(states.get(device), { name: `geraet-${device}.json`, parents: [root], appProperties: { sg: 'state', device } }, new Blob([text], { type: 'application/json' }))
      states.set(device, file.id)
      return revOf(file)
    },
    async removeState(device) {
      const id = states.get(device)
      if (id) await call(`${API}/${id}`, { method: 'DELETE' })
      states.delete(device)
    },
    async readContent(id) {
      const blob = await (await media(idFor(contents, id))).blob()
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as string)
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(blob)
      })
    },
    async writeContent(id, dataUrl) {
      filesFolder ??= (await folder('files', 'dateien', root))[0].id
      // `fetch` auf eine data-URL liefert die Bytes samt Dateiart, ohne Netzzugriff.
      const blob = await (await fetch(dataUrl)).blob()
      const file = await upload(undefined, { name: id, parents: [filesFolder], ...(blob.type ? { mimeType: blob.type } : {}), appProperties: { sg: 'content', file: id } }, blob)
      contents.set(id, file.id)
    },
    // Nur die eigenen Dateien. Ordner bleiben, damit nichts verschwindet, was der Nutzer hineingelegt hat.
    async clear() {
      await list()
      for (const id of [...states.values(), ...contents.values()]) await call(`${API}/${id}`, { method: 'DELETE' })
      states.clear()
      contents.clear()
    },
  }
}
