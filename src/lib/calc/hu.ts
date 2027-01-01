import { addMonths } from '../format'
import type { RecurringTask } from '../../types'
import { FIRST_VEHICLE, taskId } from './vehicles'

export function huTask(month: string, lastDate?: string, vehicleId = FIRST_VEHICLE) {
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Bitte Monat und Jahr im Format JJJJ-MM angeben.')
  const targetDate = addMonths(month + '-31', 0)
  if (lastDate && targetDate <= lastDate) throw new Error('Die nächste HU muss nach dem Prüftermin liegen.')
  return {
    id: taskId(vehicleId, 'hu'), key: 'hu', title: 'Hauptuntersuchung (TÜV)', category: 'HU', priority: 'hoch', targetDate, lastDate,
  } satisfies Pick<RecurringTask, 'id' | 'key' | 'title' | 'category' | 'priority' | 'targetDate' | 'lastDate'>
}
