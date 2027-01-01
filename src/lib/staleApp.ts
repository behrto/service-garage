import { applyUpdate } from './update'

/**
 * Nach einer neuen Veröffentlichung gibt es die alten Programmteile nicht mehr.
 * Ein noch offener Tab kann dann nichts nachladen.
 */
export const isLoadError = (err: unknown) => /module script failed|dynamically imported module/i.test(String((err as Error)?.message ?? err))

export function offerReloadOnLoadError() {
  window.addEventListener('vite:preloadError', () => {
    if (window.confirm('Ein Teil der App konnte nicht geladen werden, meist weil sie inzwischen aktualisiert wurde. Jetzt aktualisieren? Danach bitte Dateien erneut auswählen.')) void applyUpdate()
  })
}
