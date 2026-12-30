/** Kacheln, die sich per Ziehen umsortieren lassen, mit denselben Gesten wie in Findash. */
import { closestCenter, DndContext, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState, type ReactNode } from 'react'
import { reconcileOrder } from '../lib/tileOrder'

function Tile({ id, children }: { id: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      // Sonst zieht der Browser Links selbst und stört das Umsortieren.
      onDragStart={(e) => e.preventDefault()}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`min-w-0 cursor-grab select-none rounded-2xl [-webkit-touch-callout:none] [&>*]:h-full ${isDragging ? 'relative z-10 cursor-grabbing opacity-80 shadow-2xl shadow-black/60' : ''}`}
    >
      {children}
    </div>
  )
}

export function SortableGrid({ tiles, order, onReorder, className }: {
  tiles: Record<string, ReactNode>
  order: string[] | undefined
  onReorder: (order: string[]) => void
  className: string
}) {
  const all = Object.keys(tiles)
  // Eigener Stand, damit die Kachel beim Loslassen nicht kurz zurückspringt.
  const [local, setLocal] = useState({ source: order, ids: order })
  if (local.source !== order) setLocal({ source: order, ids: order })
  const ids = reconcileOrder(local.ids, all)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return
        const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
        setLocal({ source: order, ids: next })
        onReorder(next)
      }}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <div className={className}>
          {ids.map((id) => <Tile key={id} id={id}>{tiles[id]}</Tile>)}
        </div>
      </SortableContext>
    </DndContext>
  )
}
