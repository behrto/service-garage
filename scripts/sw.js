// Vorlage für den Service Worker. Der Build setzt Version und Dateiliste ein (siehe vite.config.ts).
// Jede Version liegt vollständig in einem eigenen Cache und wird nur als Ganzes gewechselt.
// Es werden ausschließlich eigene Dateien gespeichert, IndexedDB wird hier nie angefasst.
const PREFIX = 'service-garage-'
const APP = `${PREFIX}app-__VERSION__`
const OCR = `${PREFIX}ocr-__OCR_VERSION__`
const META = `${PREFIX}meta`
/** [Pfad, Prüfsumme] aller Dateien dieser Version. */
const FILES = __FILES__
/** Texterkennung: wird erst nach der ersten Nutzung behalten. */
const OCR_FILES = __OCR_FILES__

const scope = new URL(self.registration.scope)
const url = (path) => new URL(path, scope).href
const known = new Set(FILES.map(([path]) => path))

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP)
    try {
      // Am HTTP-Cache vorbei und mit Prüfsumme: Eine gemischte oder halbe Version wird nie aktiv.
      await cache.addAll(FILES.map(([path, integrity]) => new Request(url(path), { cache: 'reload', integrity })))
    } catch (err) {
      await caches.delete(APP)
      throw err
    }
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const meta = await caches.open(META)
    const previous = await (await meta.match(url('active')))?.text()
    await meta.put(url('active'), new Response(APP))
    // Die vorige Version bleibt für offene Tabs. Wird schon die nächste geladen, räumt diese später auf.
    if (!self.registration.installing && !self.registration.waiting) {
      const keep = [APP, previous, OCR, META]
      for (const name of await caches.keys()) if (name.startsWith(PREFIX) && !keep.includes(name)) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

const match = async (name, path) => (await caches.open(name)).match(url(path), { ignoreVary: true })

/** Programmteile, die ein noch offener Tab aus einer früheren Version braucht. */
async function older(path) {
  for (const name of await caches.keys()) {
    const hit = name.startsWith(`${PREFIX}app-`) && (await match(name, path))
    if (hit) return hit
  }
}

async function ocr(path, request) {
  const hit = await match(OCR, path)
  if (hit) return hit
  const response = await fetch(request)
  // Ein voller Speicher darf die Texterkennung nicht stören.
  if (response.status === 200) await (await caches.open(OCR)).put(url(path), response.clone()).catch(() => {})
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const target = new URL(request.url)
  // Google und alles Fremde geht unberührt durch.
  if (target.origin !== scope.origin || !target.pathname.startsWith(scope.pathname)) return
  const path = target.pathname.slice(scope.pathname.length)
  // Die Startseite kommt aus der aktiven Version, nie zuerst aus dem Netz: Sonst liefe offline
  // alter Code gegen eine bereits umgestellte Datenbank.
  if (request.mode === 'navigate') {
    if (path === '' || path === 'index.html') event.respondWith((async () => (await match(APP, 'index.html')) ?? fetch(request))())
  } else if (known.has(path)) event.respondWith((async () => (await match(APP, path)) ?? fetch(request))())
  else if (OCR_FILES.includes(path)) event.respondWith(ocr(path, request))
  else if (path.startsWith('assets/')) event.respondWith((async () => (await older(path)) ?? fetch(request))())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find((c) => c.url.startsWith(scope.href))
    if (!open) return self.clients.openWindow(url('#/erinnerungen'))
    // Nicht neu laden: Die App wechselt selbst die Seite, wenn kein Formular offen ist.
    open.postMessage('OPEN_REMINDERS')
    return open.focus()
  })())
})
