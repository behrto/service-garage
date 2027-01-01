import { useEffect } from 'react'
import { EDITING_LOCK } from './sync/status'

let open = 0
/** Offene Eingaben in diesem Tab. */
export const editingCount = () => open

/**
 * Solange etwas bearbeitet wird, übernimmt der Abgleich nichts und die App wird nicht
 * aktualisiert, auch nicht aus anderen Tabs.
 */
export function useEditingLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    open++
    let release = () => {}
    if (navigator.locks) {
      const held = new Promise<void>((resolve) => { release = resolve })
      void navigator.locks.request(EDITING_LOCK, { mode: 'shared' }, () => held)
    }
    return () => {
      open--
      release()
    }
  }, [active])
}
