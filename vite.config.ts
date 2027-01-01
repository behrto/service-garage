import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** `false` veröffentlicht den Notausgang: Der Service Worker meldet sich ab und leert seine Caches. */
const SERVICE_WORKER = true

const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('base64')
const version = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 12)

/** Erzeugt `sw.js` mit Dateiliste und Versionskennung aus dem fertigen Build. */
function serviceWorker(): Plugin {
  let out = ''
  return {
    name: 'service-worker',
    apply: 'build',
    configResolved: (config) => { out = resolve(config.root, config.build.outDir) },
    closeBundle() {
      if (!existsSync(join(out, 'index.html'))) return
      const source = (name: string) => readFileSync(new URL(`./scripts/${name}`, import.meta.url), 'utf8')
      if (!SERVICE_WORKER) return writeFileSync(join(out, 'sw.js'), source('sw-notausgang.js'))
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && !f.name.startsWith('.'))
        .map((f) => relative(out, join(f.parentPath, f.name)).split(sep).join('/'))
        .filter((path) => path !== 'sw.js')
        .sort()
        .map((path) => [path, `sha256-${sha(readFileSync(join(out, path)))}`])
      const app = files.filter(([path]) => !path.startsWith('ocr/'))
      const ocr = files.filter(([path]) => path.startsWith('ocr/'))
      const template = source('sw.js')
      writeFileSync(join(out, 'sw.js'), template
        .replace('__VERSION__', version([template, app]))
        .replace('__OCR_VERSION__', version(ocr))
        .replace('__FILES__', JSON.stringify(app))
        .replace('__OCR_FILES__', JSON.stringify(ocr.map(([path]) => path))))
    },
  }
}

export default defineConfig({
  base: '/service-garage/',
  // Beim Notausgang meldet die App nichts mehr an, sonst würde die Abmeldung aufgehoben.
  define: { __SERVICE_WORKER__: JSON.stringify(SERVICE_WORKER) },
  plugins: [react(), tailwindcss(), serviceWorker()],
})
