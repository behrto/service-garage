import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../data/defaults'
import type { ReminderSettings } from '../types'
import { parseBackup } from './backup'
import { assertKnownSchema, db, SCHEMA_VERSION } from './db'
import { content, reconcile, stamp, type State, type Rec } from './sync/engine'
import { buildFile, FORMAT, parseFile } from './sync/format'

const reminders: ReminderSettings = { kinds: { hu: { days: 60 }, own: { off: true, km: 500 } }, summerFrom: '04-01', winterFrom: '10-15' }
const backup = (extra: object) => JSON.stringify({ app: 'service-garage', version: 1, exportedAt: '', data: { settings: [{ ...defaultSettings(), ...extra }] } })

const state = (device: string, settings: Rec): State => ({ device, local: new Map([['settings/settings', settings]]), tracked: new Map(), conflicts: new Map() })
const file = (s: State) => parseFile(buildFile({ device: { id: s.device, name: s.device }, names: {}, tracked: stamp(s, '2026-06-01T00:00:00.000Z'), withContent: new Set(), writtenAt: '' }))

describe('Einstellungen der Erinnerungen', () => {
  it('Backup mit und ohne Feld; unbekannte Angaben bleiben erhalten', () => {
    expect(parseBackup(backup({})).data.settings[0]).not.toHaveProperty('reminders')
    expect(parseBackup(backup({ reminders })).data.settings[0].reminders).toEqual(reminders)
    const future = { kinds: { neu: { days: 1, sonstiges: true } }, neuesFeld: 'x' }
    expect(parseBackup(backup({ reminders: future })).data.settings[0].reminders).toEqual(future)
  })

  it('ungültige Werte werden abgelehnt', () => {
    for (const bad of [{ summerFrom: '13-01' }, { winterFrom: '1.4.' }, { kinds: { hu: { days: -1 } } }, { kinds: { hu: { km: 1.5 } } }, { kinds: { hu: { off: 'ja' } } }]) {
      expect(() => parseBackup(backup({ reminders: bad })), JSON.stringify(bad)).toThrow('reminders')
    }
  })

  it('Abgleich ohne neues Format, in beide Richtungen', () => {
    expect(FORMAT).toBe(1)
    const old = { ...defaultSettings(), setupDone: true, soonDays: 14 } as unknown as Rec
    const withField = { ...old, reminders } as Rec
    expect(file(state('a', withField)).records.get('settings/settings')!.data!.reminders).toEqual(reminders)
    // Eine Seite ergänzt das Feld, die andere kennt es nicht: wird ohne Konflikt übernommen.
    const a = state('a', old)
    const known = stamp(a, '2026-05-01T00:00:00.000Z')
    const remote = stamp({ ...a, device: 'b', local: new Map([['settings/settings', withField]]), tracked: known }, '2026-06-01T00:00:00.000Z')
    const result = reconcile({ ...a, tracked: known }, [remote], { now: '2026-06-02T00:00:00.000Z' })
    expect(result.conflicts.size).toBe(0)
    expect(result.writes.get('settings/settings')!.reminders).toEqual(reminders)
    expect(content('settings', withField)).not.toBe(content('settings', old))
  })

  it('kennt die höchste Datenbankversion', () => {
    expect(db.verno).toBe(SCHEMA_VERSION)
    expect(assertKnownSchema).toBeTypeOf('function')
  })
})
