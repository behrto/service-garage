/**
 * Fahrzeugauswahl dieses Tabs. Ein Wechsel in einem anderen Tab verstellt die Ansicht nicht.
 * `shown` ist das Fahrzeug, dessen Daten gerade angezeigt werden; nur dorthin wird Neues gespeichert.
 */
import { FIRST_VEHICLE } from './calc/vehicles'

let wanted: string | undefined
let shown = FIRST_VEHICLE
const listeners = new Set<() => void>()

export const wantedVehicle = () => wanted
export const shownVehicle = () => shown
export const setShownVehicle = (id: string) => { shown = id }

export function setWantedVehicle(id: string | undefined) {
  wanted = id
  listeners.forEach((fn) => fn())
}

export function subscribeVehicle(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
