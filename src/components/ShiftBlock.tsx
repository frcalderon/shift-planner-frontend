import { formatDuration } from '../domain/hours'
import { formatTime } from '../domain/time'
import { DAY_NAME, type Shift } from '../domain/types'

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
  /** Keyboard commands (arrows, Delete) reach the owner, which turns them into edit intents. */
  onKeyDown?: (event: React.KeyboardEvent<HTMLDivElement>, shift: Shift) => void
  /** Id of the element that explains the keyboard commands. */
  describedBy?: string
}

/**
 * Visual block for a shift within a day column.
 *
 * The whole block lets you move the shift, and its edges let you resize
 * it. Deletion happens via the X button, which only emits `onDelete`. The block is focusable and named
 * (`Ana · Mon 10:00–14:00 · 4.00 h`) so the keyboard can reach it; the owner handles the keys.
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
  onKeyDown,
  describedBy,
}: Props) {
  const compact = height < 42
  const interactive = !readOnly && !pending

  function removeShift(event: React.MouseEvent<HTMLButtonElement>) {
    event.stopPropagation()
    onDelete?.(shift)
  }

  const label = `${workerName} · ${DAY_NAME[shift.day].slice(0, 3)} ${formatTime(shift.start)}–${formatTime(shift.end)} · ${formatDuration(shift.end - shift.start)}${pending ? ' · saving' : ''}`

  return (
    <div
      role="group"
      aria-label={label}
      aria-describedby={interactive && onKeyDown ? describedBy : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown ? (event) => onKeyDown(event, shift) : undefined}
      className={`absolute flex touch-none flex-col overflow-hidden rounded-md px-1.5 py-1 text-white shadow-sm select-none focus-visible:z-20 focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-slate-900 ${
        interactive ? 'cursor-move' : ''
      } ${dimmed ? 'opacity-40' : ''} ${pending ? 'opacity-60 motion-safe:animate-pulse' : ''}`}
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
          className="absolute right-1 top-1 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-black/40 text-[11px] leading-none text-white hover:bg-black/60 focus-visible:outline-2 focus-visible:outline-white"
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
        <span className="pointer-events-none truncate text-[10px] leading-tight">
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
