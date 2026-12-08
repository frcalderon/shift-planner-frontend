import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { DayOfWeek, DayHours, Shift } from '../domain/types'
import { DAY_NAME } from '../domain/types'
import { formatTime } from '../domain/time'
import { calculateShiftLayout } from '../domain/shiftLayout'
import type { DragPreview, EditIntent, GridLane } from './gridTypes'
import { ShiftBlock } from './ShiftBlock'

type DragBase = {
  previewStart: number
  previewEnd: number
  /** Assignment the dragged range belongs to (the active one when creating). */
  assignmentId: string
}

type Drag =
  | (DragBase & {
      mode: 'create'
      anchor: number
    })
  | (DragBase & {
      mode: 'move'
      shiftId: string
      duration: number
      originalStart: number
      startY: number
    })
  | (DragBase & {
      mode: 'resizeStart'
      shiftId: string
      opposite: number
    })
  | (DragBase & {
      mode: 'resizeEnd'
      shiftId: string
      opposite: number
    })

type Props = {
  day: DayOfWeek
  hours: DayHours
  shifts: Shift[]
  lanes: GridLane[]
  /** Painting on the background creates shifts for this assignment; none disables creation. */
  activeAssignmentId: string | null
  minOpen: number
  step: number
  cellHeight: number
  rows: number
  /** No pointer interaction at all (also when `onIntent` is missing). */
  readOnly?: boolean
  pendingShiftIds?: ReadonlySet<string>
  onIntent?: (intent: EditIntent) => void
  onPreviewChange?: (preview: DragPreview) => void
  /** False turns the preview red and cancels the drop. */
  validatePreview?: (preview: NonNullable<DragPreview>) => boolean
  /** Called with the preview of a drop cancelled because `validatePreview` refused it (to explain why). */
  onDropRejected?: (preview: NonNullable<DragPreview>) => void
  /** Id of the element that explains the keyboard commands (referenced by the focusable blocks). */
  keyboardHelpId?: string
}

/** Length of the shift Enter creates on an empty cell. */
const KEYBOARD_SHIFT_MINUTES = 60

/** Row (cell index) corresponding to a pixel offset. */
function cellIndex(offsetY: number, cellHeight: number): number {
  return Math.floor(offsetY / cellHeight)
}

/** Start minute of cell `index`, counted from the global time axis. */
function minuteFromIndex(index: number, minOpen: number, step: number): number {
  return minOpen + index * step
}

export function DayColumn({
  day,
  hours,
  shifts,
  lanes,
  activeAssignmentId,
  minOpen,
  step,
  cellHeight,
  rows,
  readOnly = false,
  pendingShiftIds,
  onIntent,
  onPreviewChange,
  validatePreview,
  onDropRejected,
  keyboardHelpId,
}: Props) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const locked = readOnly || !onIntent
  // Keyboard cell cursor: the column itself is focusable and arrows move the cursor, Enter creates a shift there.
  const [cursor, setCursor] = useState<number | null>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const columnRef = useRef<HTMLDivElement>(null)
  // The shift a keyboard command was aimed at: if its block disappears (deleted, absorbed by a merge, new id),
  // focus must not fall back to <body>.
  const keyboardTarget = useRef<Pick<Shift, 'id' | 'assignmentId' | 'start' | 'end'> | null>(null)
  const canCreate = !locked && !hours.closed && activeAssignmentId !== null
  const lastCursor = hours.closed ? 0 : hours.closes - step
  const activeCursor = cursor === null || hours.closed ? null : Math.min(Math.max(cursor, hours.opens), lastCursor)
  const activeName = lanes.find((lane) => lane.assignmentId === activeAssignmentId)?.name

  useEffect(() => {
    cursorRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activeCursor])

  const lanesById = useMemo(
    () => new Map(lanes.map((lane) => [lane.assignmentId, lane])),
    [lanes],
  )

  const preview: DragPreview = drag
    ? {
        assignmentId: drag.assignmentId,
        day,
        shiftId: drag.mode === 'create' ? undefined : drag.shiftId,
        range: { start: drag.previewStart, end: drag.previewEnd },
      }
    : null
  const previewKey = preview
    ? `${preview.assignmentId}|${preview.shiftId ?? ''}|${preview.range.start}|${preview.range.end}`
    : null
  const previewValid = !preview || !validatePreview || validatePreview(preview)

  // Report the preview only when its range changes, and `null` once the drag ends (drop, Escape or cancel).
  const onPreviewChangeRef = useRef(onPreviewChange)
  const previewRef = useRef(preview)
  const reporting = useRef(false)
  useEffect(() => {
    onPreviewChangeRef.current = onPreviewChange
    previewRef.current = preview
  })
  useEffect(() => {
    if (previewKey === null && !reporting.current) return
    reporting.current = previewKey !== null
    onPreviewChangeRef.current?.(previewRef.current)
  }, [previewKey])

  const shiftLayout = useMemo(
    () => calculateShiftLayout(shifts),
    [shifts],
  )

  useEffect(() => {
    const target = keyboardTarget.current
    const column = columnRef.current
    if (!target || !column) return
    // Focus is somewhere else (a dialog is open, or the block kept it): nothing to restore.
    if (document.activeElement && document.activeElement !== document.body) {
      if (!document.querySelector('[aria-modal="true"]')) keyboardTarget.current = null
      return
    }
    const blockOf = (id: string) =>
      column.querySelector<HTMLElement>(`[role="group"][data-shift-id="${CSS.escape(id)}"]`)
    const touching = shifts.find(
      (s) => s.assignmentId === target.assignmentId && s.start <= target.end && s.end >= target.start,
    )
    const nearest = [...shifts].sort(
      (a, b) => Math.abs(a.start - target.start) - Math.abs(b.start - target.start),
    )[0]
    const next = [target.id, touching?.id, nearest?.id]
      .map((id) => (id ? blockOf(id) : null))
      .find((element) => element !== null)
    keyboardTarget.current = null
    ;(next ?? column).focus()
  }, [shifts])

  // Escape cancels the drag in progress without applying any change.
  useEffect(() => {
    if (!drag) return

    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDrag(null)
      }
    }

    window.addEventListener('keydown', handleKey)

    return () => window.removeEventListener('keydown', handleKey)
  }, [drag])

  function handleColumnKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    // Keys of the blocks inside bubble up: only the column's own focus drives the cursor.
    if (event.target !== event.currentTarget || !canCreate || hours.closed || activeCursor === null) return
    if (event.ctrlKey || event.metaKey || event.altKey) return

    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault()
      const next = activeCursor + (event.key === 'ArrowDown' ? step : -step)
      setCursor(Math.min(Math.max(next, hours.opens), lastCursor))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const end = Math.min(activeCursor + KEYBOARD_SHIFT_MINUTES, hours.closes)
      onIntent?.({ kind: 'create', assignmentId: activeAssignmentId as string, day, range: { start: activeCursor, end } })
    }
  }

  /**
   * Arrows move the focused shift by one step (Shift: change its end, Alt: change its start), Delete/Backspace asks
   * to delete it. Everything goes out as the same intents the pointer produces.
   */
  function handleShiftKeyDown(event: ReactKeyboardEvent<HTMLDivElement>, shift: Shift) {
    if (event.target !== event.currentTarget || locked || pendingShiftIds?.has(shift.id)) return
    if (event.ctrlKey || event.metaKey) return

    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      keyboardTarget.current = shift
      onIntent?.({ kind: 'delete', shiftId: shift.id })
      return
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()

    const delta = event.key === 'ArrowDown' ? step : -step
    let start = shift.start
    let end = shift.end
    if (event.shiftKey) end = Math.max(end + delta, start + step)
    else if (event.altKey) start = Math.min(start + delta, end - step)
    else {
      start += delta
      end += delta
    }
    if (start === shift.start && end === shift.end) return
    // Stay inside the opening hours (a shift already outside may only move back towards them); `planEdit` has the last word.
    if (hours.closed || start < Math.min(hours.opens, shift.start) || end > Math.max(hours.closes, shift.end)) return
    keyboardTarget.current = shift
    onIntent?.({ kind: 'update', shiftId: shift.id, range: { start, end } })
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (locked) return
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-drag-role]')
    // A shift without handles (saving) is not empty background: painting must not start under it.
    if (!target && (event.target as HTMLElement).closest('[data-shift-id]')) return
    const y = event.clientY - event.currentTarget.getBoundingClientRect().top

    if (target) {
      const shiftId = target.dataset.shiftId as string
      const shift = shifts.find((s) => s.id === shiftId)

      if (!shift || pendingShiftIds?.has(shiftId)) return

      event.currentTarget.setPointerCapture(event.pointerId)

      switch (target.dataset.dragRole) {
        case 'move':
          setDrag({
            mode: 'move',
            assignmentId: shift.assignmentId,
            shiftId,
            duration: shift.end - shift.start,
            originalStart: shift.start,
            startY: y,
            previewStart: shift.start,
            previewEnd: shift.end,
          })
          break

        case 'resize-start':
          setDrag({
            mode: 'resizeStart',
            assignmentId: shift.assignmentId,
            shiftId,
            opposite: shift.end,
            previewStart: shift.start,
            previewEnd: shift.end,
          })
          break

        case 'resize-end':
          setDrag({
            mode: 'resizeEnd',
            assignmentId: shift.assignmentId,
            shiftId,
            opposite: shift.start,
            previewStart: shift.start,
            previewEnd: shift.end,
          })
          break
      }

      return
    }

    // Empty background: creates a shift for the active assignment.
    if (hours.closed || !activeAssignmentId) return

    const minute = minuteFromIndex(
      cellIndex(y, cellHeight),
      minOpen,
      step,
    )

    if (minute < hours.opens || minute >= hours.closes) return

    event.currentTarget.setPointerCapture(event.pointerId)

    setDrag({
      mode: 'create',
      assignmentId: activeAssignmentId,
      anchor: minute,
      previewStart: minute,
      previewEnd: minute + step,
    })
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag || hours.closed) return

    const y = event.clientY - event.currentTarget.getBoundingClientRect().top

    if (drag.mode === 'create') {
      const current = minuteFromIndex(
        cellIndex(y, cellHeight),
        minOpen,
        step,
      )

      const start = Math.max(
        Math.min(drag.anchor, current),
        hours.opens,
      )

      const end = Math.min(
        Math.max(drag.anchor, current) + step,
        hours.closes,
      )

      if (end > start) {
        setDrag({
          ...drag,
          previewStart: start,
          previewEnd: end,
        })
      }

      return
    }

    if (drag.mode === 'move') {
      const deltaCells = Math.round(
        (y - drag.startY) / cellHeight,
      )

      let start =
        drag.originalStart + deltaCells * step

      let end = start + drag.duration

      if (start < hours.opens) {
        start = hours.opens
        end = start + drag.duration
      }

      if (end > hours.closes) {
        end = hours.closes
        start = end - drag.duration
      }

      setDrag({
        ...drag,
        previewStart: start,
        previewEnd: end,
      })

      return
    }

    const minute = minuteFromIndex(
      cellIndex(y, cellHeight),
      minOpen,
      step,
    )

    if (drag.mode === 'resizeEnd') {
      const end = Math.min(
        Math.max(minute + step, drag.opposite + step),
        hours.closes,
      )

      setDrag({
        ...drag,
        previewStart: drag.opposite,
        previewEnd: end,
      })
    } else {
      const start = Math.max(
        Math.min(minute, drag.opposite - step),
        hours.opens,
      )

      setDrag({
        ...drag,
        previewStart: start,
        previewEnd: drag.opposite,
      })
    }
  }

  function handlePointerUp() {
    if (!drag) return
    const range = { start: drag.previewStart, end: drag.previewEnd }

    if (previewValid) {
      if (drag.mode === 'create') {
        onIntent?.({ kind: 'create', assignmentId: drag.assignmentId, day, range })
      } else if (drag.mode === 'move') {
        // A move that did not change the start is not an edit.
        if (drag.previewStart !== drag.originalStart) onIntent?.({ kind: 'update', shiftId: drag.shiftId, range })
      } else {
        onIntent?.({ kind: 'update', shiftId: drag.shiftId, range })
      }
    } else if (preview) {
      onDropRejected?.(preview)
    }

    setDrag(null)
  }

  const draggedId =
    drag && drag.mode !== 'create'
      ? drag.shiftId
      : null

  return (
    <div
      ref={columnRef}
      role="group"
      aria-label={DAY_NAME[day]}
      aria-disabled={hours.closed || undefined}
      data-closed={hours.closed || undefined}
      data-axis-start={minOpen}
      data-cell-height={cellHeight}
      data-step={step}
      tabIndex={canCreate ? 0 : undefined}
      onFocus={(event) => {
        if (event.target === event.currentTarget && cursor === null && !hours.closed) setCursor(hours.opens)
      }}
      onBlur={(event) => {
        if (event.target === event.currentTarget) setCursor(null)
      }}
      onKeyDown={handleColumnKeyDown}
      className="relative touch-none select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-slate-900"
      style={{ height: rows * cellHeight }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={() => setDrag(null)}
    >
      <div className="absolute inset-0 flex flex-col">
        {Array.from({ length: rows }, (_, index) => {
          const minute = minuteFromIndex(index, minOpen, step)

          const withinHours =
            !hours.closed &&
            minute >= hours.opens &&
            minute < hours.closes

          const onTheHour = minute % 60 === 0

          return (
            <div
              key={minute}
              style={{ height: cellHeight }}
              className={`border-b ${
                onTheHour
                  ? 'border-slate-300'
                  : 'border-slate-100'
              } ${
                withinHours
                  ? 'bg-white'
                  : 'bg-slate-100'
              }`}
            />
          )
        })}
      </div>

      {hours.closed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium text-slate-600">
          Closed
        </div>
      )}

      {shiftLayout
        .filter(({ shift }) => shift.id !== draggedId)
        .map(({ shift, left, width }) => {
          const lane = lanesById.get(shift.assignmentId)

          if (!lane) return null

          return (
            <ShiftBlock
              key={shift.id}
              shift={shift}
              color={lane.color}
              workerName={lane.name}
              top={
                ((shift.start - minOpen) / step) *
                cellHeight
              }
              height={
                ((shift.end - shift.start) / step) *
                cellHeight
              }
              left={left}
              width={width}
              readOnly={locked}
              pending={pendingShiftIds?.has(shift.id) ?? false}
              describedBy={keyboardHelpId}
              onKeyDown={handleShiftKeyDown}
              onDelete={
                onIntent ? (target) => onIntent({ kind: 'delete', shiftId: target.id }) : undefined
              }
            />
          )
        })}

      {activeCursor !== null && !drag && (
        <div
          ref={cursorRef}
          aria-hidden
          data-keyboard-cursor
          className="pointer-events-none absolute inset-x-0.5 rounded-md border-2 border-dashed border-slate-900 bg-slate-900/10"
          style={{
            top: ((activeCursor - minOpen) / step) * cellHeight,
            height:
              (Math.min(KEYBOARD_SHIFT_MINUTES, lastCursor + step - activeCursor) / step) * cellHeight,
          }}
        />
      )}

      <div aria-live="polite" className="sr-only">
        {activeCursor !== null &&
          `${formatTime(activeCursor)}. Press Enter to add a one-hour shift${activeName ? ` for ${activeName}` : ''}.`}
      </div>

      {drag && (
        <div
          className={`pointer-events-none absolute inset-x-0.5 rounded-md border-2 border-dashed ${
            previewValid ? 'border-sky-500 bg-sky-200/60' : 'border-red-500 bg-red-200/60'
          }`}
          style={{
            top:
              ((drag.previewStart - minOpen) /
                step) *
              cellHeight,
            height:
              ((drag.previewEnd -
                drag.previewStart) /
                step) *
              cellHeight,
          }}
        />
      )}
    </div>
  )
}
