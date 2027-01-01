/** Systemhinweise. Sie erscheinen nur, während die App geöffnet ist oder in den Vordergrund kommt. */
import { db } from './db'
import { inQuietHours, markShown, notificationText, reminders, unshown, type ReminderSources } from './calc/reminders'
import { today } from './format'
import { deviceState, patchDevice } from './reminderStore'
import { defaultSettings } from '../data/defaults'

export const notificationsSupported = () => typeof window !== 'undefined' && 'Notification' in window

/** Alles für die Fristen. Ausschließlich Dexie-Abfragen, damit `useLiveQuery` mitbekommt, was sich ändert. */
export async function loadReminderData() {
  const sources: ReminderSources = {
    vehicle: await db.vehicle.toArray(),
    tasks: await db.tasks.toArray(),
    maintenance: await db.maintenance.toArray(),
    wheelSets: await db.wheelSets.toArray(),
    tireChanges: await db.tireChanges.toArray(),
    measurements: await db.measurements.toArray(),
    expenses: await db.expenses.toArray(),
    modifications: await db.modifications.toArray(),
    attachments: await db.attachments.toArray(),
  }
  return { sources, settings: (await db.settings.get('settings')) ?? defaultSettings() }
}

async function show(text: { title: string; body: string }, tag: string) {
  const options = { body: text.body, tag, icon: `${import.meta.env.BASE_URL}garage-192.png`, lang: 'de' }
  const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined
  // Auf Mobilgeräten geht es nur über den Service Worker.
  if (registration?.active) await registration.showNotification(text.title, options)
  else new Notification(text.title, options)
}

const allowed = () => notificationsSupported() && Notification.permission === 'granted'

/** Aus einem Klick heraus aufrufen. */
export async function allowNotifications() {
  const permission = await Notification.requestPermission()
  patchDevice(() => ({ consent: permission === 'granted' }))
  if (permission === 'granted') await checkNotifications()
  return permission
}

/** Auf ausdrücklichen Wunsch, daher auch in der Ruhezeit. */
export const testNotification = () => show({ title: 'Service Garage', body: 'Testhinweis: So sehen die Erinnerungen aus.' }, 'service-garage-test')

const LOCK = 'service-garage-notify'

/** Zeigt neue Fristen einmal je Stufe, auch bei mehreren Tabs. */
export async function checkNotifications(now = new Date()) {
  const ready = () => {
    const state = deviceState()
    return Boolean(state.consent) && allowed() && document.visibilityState === 'visible' && !inQuietHours(now, state.quiet)
  }
  if (!ready()) return
  const run = async () => {
    const { sources, settings } = await loadReminderData()
    // Erst nach der Sperre lesen: Ein anderer Tab kann gerade dasselbe gezeigt haben.
    const { shown, hidden, detailed } = deviceState()
    const due = unshown(reminders(sources, settings, today(now)), shown, hidden)
    if (!due.length) return
    await show(notificationText(due, Boolean(detailed)), `service-garage-${due.map((r) => `${r.id}:${r.stage}`).join(',')}`.slice(0, 120))
    patchDevice((state) => ({ shown: markShown(state.shown, due) }))
  }
  if (navigator.locks) await navigator.locks.request(LOCK, run)
  else await run()
}

export function startNotifications() {
  const check = () => { checkNotifications().catch((err) => console.warn('Hinweis nicht möglich:', err)) }
  document.addEventListener('visibilitychange', check)
  // Solange die App offen ist: nach der Ruhezeit und bei Datumswechsel nachholen.
  const timer = setInterval(check, 5 * 60_000)
  check()
  return () => {
    document.removeEventListener('visibilitychange', check)
    clearInterval(timer)
  }
}
