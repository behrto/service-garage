import { stopBackup } from '../lib/autoBackup'
import { Upload } from 'lucide-react'
import { useState } from 'react'
import { importFile } from '../lib/backup'

export function ImportButton({ label = 'Backup importieren' }: { label?: string }) {
  const [error, setError] = useState('')
  return (
    <div>
      <label className="btn focus-within:border-accent">
        <Upload size={16} /> {label}
        <input
          type="file"
          accept=".json,application/json"
          className="sr-only"
          onChange={async (e) => {
            const input = e.currentTarget
            const file = input.files?.[0]
            if (!file) return
            setError('')
            try {
              if (await importFile(file, stopBackup)) window.alert('Die Daten wurden erfolgreich eingespielt.')
            } catch (err) {
              setError((err as Error).message)
            }
            input.value = ''
          }}
        />
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
    </div>
  )
}
