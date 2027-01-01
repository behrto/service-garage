// Notausgang: meldet den Service Worker ab und leert die Caches dieser App. IndexedDB bleibt unberührt.
// Einsatz: in vite.config.ts `SERVICE_WORKER = false` setzen und veröffentlichen.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Nur eigene Caches: Unter derselben Adresse können weitere Projekte liegen.
    for (const name of await caches.keys()) if (name.startsWith('service-garage-')) await caches.delete(name)
    await self.registration.unregister()
  })())
})
