import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { huTask } from './hu'
import { evaluateTasks } from './tasks'
import { parseBackup } from '../backup'
import { DataContext, type Data } from '../../hooks/useData'
import { defaultSettings, defaultVehicle } from '../../data/defaults'
import { Dashboard } from '../../pages/Dashboard'
import { Tasks } from '../../pages/Tasks'
import { Fuel } from '../../pages/Fuel'
import { dueText } from '../../pages/taskText'

const task = { ...huTask('2028-02', '2026-02-20'), createdAt: '', updatedAt: '' }
const state = (today: string) => evaluateTasks([task], { today, soonDays: 30, soonKm: 1000, maintenance: [] })[0]

it('setzt die HU auf das Monatsende und prüft das Folgejahr', () => {
  expect(task.targetDate).toBe('2028-02-29')
  expect(huTask('2029-02').targetDate).toBe('2029-02-28')
  expect(huTask('2029-12').targetDate).toBe('2029-12-31')
  expect(() => huTask('2027-13')).toThrow()
  expect(() => huTask('2027-01', '2027-02-01')).toThrow()
})
it('nutzt die eingestellte Vorwarnzeit und bleibt nach bestandener HU aktiv', () => {
  expect(state('2028-01-29').status).toBe('ok')
  expect(state('2028-01-30').status).toBe('soon')
  expect(dueText(state('2028-02-29'))).toBe('heute fällig')
  expect(state('2028-03-01').status).toBe('overdue')
})
it('erhält HU und Folgefrist im Aufgaben-Backup', () => {
  const json = JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '', data: { tasks: [task] } })
  expect(parseBackup(json).data.tasks).toEqual([task])
})
const data: Data = { vehicle: defaultVehicle(), settings: defaultSettings(), maintenance: [], tasks: [task], expenses: [], tireChanges: [], measurements: [], wheelSets: [], brakes: [], care: [], modifications: [] }
it('zeigt den HU-Termin auf Dashboard und Aufgabenseite', () => {
  for (const Page of [Dashboard, Tasks]) {
    const html = renderToStaticMarkup(<MemoryRouter><DataContext.Provider value={data}><Page /></DataContext.Provider></MemoryRouter>)
    expect(html).toContain('29.02.2028')
    expect(html).toContain('HU bestanden')
  }
})
it('zeigt im Tankbuch den Verbrauch zwischen zwei Volltankungen', () => {
  const expenses = [100, 600].map(km => ({ id: String(km), createdAt: '', updatedAt: '', category: 'Kraftstoff' as const, date: '2027-01-01', km, liters: 35, amount: 70, fill: 'Voll' as const }))
  const html = renderToStaticMarkup(<DataContext.Provider value={{ ...data, expenses }}><Fuel /></DataContext.Provider>)
  expect(html).toContain('7 l/100 km auf 500 km')
})
