import { ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Field } from '../features/fields'
import type { TableName, Tables } from '../lib/db'
import { remove, save, type Draft } from '../lib/repo'
import { EntityForm } from './EntityForm'
import { Empty, Modal } from './ui'

export function RecordActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="no-print flex shrink-0 gap-1">
      <button className="btn btn-icon" onClick={onEdit} aria-label="Bearbeiten" title="Bearbeiten"><Pencil size={15} /></button>
      <button className="btn btn-icon" onClick={onDelete} aria-label="Löschen" title="Löschen"><Trash2 size={15} /></button>
    </div>
  )
}

export const confirmRemove = (table: TableName, id: string, name: string) => {
  if (window.confirm(`„${name}“ wirklich löschen?`)) return remove(table, id)
}

/** Liste mit Anlegen, Bearbeiten und Löschen für eine Tabelle. */
export function Crud<K extends TableName>({ table, items, fields, noun, template, title, render, empty, onSaved, noAdd, collapsible, actions }: {
  table: K
  items: Tables[K][]
  fields: Field<Tables[K]>[] | ((item: Partial<Tables[K]>) => Field<Tables[K]>[])
  noun: string
  template?: () => Partial<Tables[K]>
  title: (item: Tables[K]) => string
  render: (item: Tables[K]) => ReactNode
  empty: string
  onSaved?: (item: Draft<Tables[K]>) => unknown
  /** Für reine Ablagelisten ohne Anlegen-Knopf. */
  noAdd?: boolean
  /** Einträge zeigen erst nach einem Klick auf den Titel ihre Details. */
  collapsible?: boolean
  /** Weiterer Knopf neben „erfassen“, gleich groß. */
  actions?: ReactNode
}) {
  const [editing, setEditing] = useState<Partial<Tables[K]> | null>(null)
  const [open, setOpen] = useState<string[]>([])
  const toggle = (id: string) => setOpen((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
  return (
    <>
      {!noAdd && (
        <div className={`no-print mb-3 ${actions ? 'grid grid-cols-2 gap-2 sm:ml-auto sm:w-fit [&>*]:justify-center [&>*]:text-center' : 'flex justify-end'}`}>
          {actions}
          <button className="btn btn-primary" onClick={() => setEditing(template?.() ?? {})}><Plus size={16} /> {noun} erfassen</button>
        </div>
      )}
      {items.length === 0 && <Empty>{empty}</Empty>}
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id} className="card">
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 break-words font-semibold">
                {collapsible ? (
                  <button className="flex cursor-pointer items-center gap-2 text-left" aria-expanded={open.includes(item.id)} onClick={() => toggle(item.id)}>
                    <ChevronRight size={16} className={`shrink-0 transition-transform ${open.includes(item.id) ? 'rotate-90' : ''}`} />
                    {title(item)}
                  </button>
                ) : title(item)}
              </h3>
              <RecordActions onEdit={() => setEditing(item)} onDelete={() => confirmRemove(table, item.id, title(item))} />
            </div>
            {(!collapsible || open.includes(item.id)) && render(item)}
          </li>
        ))}
      </ul>
      {editing && (
        <Modal title={`${noun} ${editing.id ? 'bearbeiten' : 'erfassen'}`} onClose={() => setEditing(null)}>
          <EntityForm
            fields={typeof fields === 'function' ? fields(editing) : fields}
            initial={editing}
            onSubmit={async (value) => {
              await save(table, value)
              await onSaved?.(value)
              setEditing(null)
            }}
          />
        </Modal>
      )}
    </>
  )
}
