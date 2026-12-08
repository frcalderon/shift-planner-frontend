import { formatDuration } from '../domain/hours'
import { formatTime } from '../domain/time'
import type { Shift } from '../domain/types'

type Props = {
  shift: Shift
  color: string
  workerName: string
  top: number
  height: number
  left: number
  width: number
  dimmed?: boolean
  /** No move, resize or delete handles. */
  readOnly?: boolean
  /** A write for this shift is in flight: shown as saving and not interactive. */
  pending?: boolean
  /** Shows the X button when given. */
  onDelete?: (shift: Shift) => void
}

/**
 * Visual block for a shift within a day column.
 *
 * The whole block lets you move the shift, and its edges let you resize
 * it. Deletion happens via the X button, which only emits `onDelete`.
 */
export function ShiftBlock({
  shift,
  color,
  workerName,
  top,
  height,
  left,
  width,
  dimmed = false,
  readOnly = false,
  pending = false,
  onDelete,
}: Props) {
  const compact = height < 42
  const interactive = !readOnly && !pending

  function removeShift(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation()
    onDelete?.(shift)
  }

  return (
    <div
      className={`absolute flex touch-none flex-col overflow-hidden rounded-md px-1.5 py-1 text-white shadow-sm select-none ${
        interactive ? 'cursor-move' : ''
      } ${dimmed ? 'opacity-40' : ''} ${pending ? 'animate-pulse opacity-60' : ''}`}
      style={{
        top,
        height,
        left: `${left}%`,
        width: `${width}%`,
        backgroundColor: color,
      }}
      data-shift-id={shift.id}
      data-drag-role={interactive ? 'move' : undefined}
      aria-busy={pending || undefined}
    >
      {interactive && (
        <div
          className="absolute inset-x-0 top-0 h-2 cursor-ns-resize pointer-coarse:h-4"
          data-drag-role="resize-start"
          data-shift-id={shift.id}
        />
      )}

      {interactive && onDelete && (
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={removeShift}
          className="absolute right-1 top-1 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-black/20 text-[11px] leading-none text-white hover:bg-black/40"
          aria-label={`Delete shift for ${workerName}`}
          title="Delete shift"
        >
          ×
        </button>
      )}

      <span className="pointer-events-none truncate pr-4 text-[11px] leading-tight font-semibold">
        {workerName}
      </span>

      <span className="pointer-events-none truncate text-[10px] leading-tight">
        {formatTime(shift.start)} – {formatTime(shift.end)}
      </span>

      {!compact && (
        <span className="pointer-events-none truncate text-[10px] leading-tight opacity-80">
          {formatDuration(shift.end - shift.start)}
        </span>
      )}

      {interactive && (
        <div
          className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize pointer-coarse:h-4"
          data-drag-role="resize-end"
          data-shift-id={shift.id}
        />
      )}
    </div>
  )
}
