import { useId } from 'react'
import { formatTime, parseTime } from '../../domain/time'
import { DAY_NAME, DAYS_OF_WEEK } from '../../domain/types'
import type { DayOfWeek } from '../../domain/types'
import { dayPath, fieldPath, setDayClosed, validateWeeklyHours, type DayDraft, type WeeklyHoursDraft } from './weeklyHours'

export type WeeklyHoursEditorProps = {
  value: WeeklyHoursDraft
  onChange: (value: WeeklyHoursDraft) => void
  /** Messages from the server by backend field path (`days[2].closesAt`, `days[2]`), shown on the matching row. */
  serverErrors?: Record<string, string>
  /** Called with the backend path of the input the user just edited (to drop its server error). */
  onEditField?: (path: string) => void
  disabled?: boolean
}

/**
 * Controlled editor of seven opening-hours rows (Monday to Sunday): a closed toggle and opens/closes time
 * inputs per day, with inline validation that mirrors the backend. It fetches nothing and knows no store.
 */
export function WeeklyHoursEditor({ value, onChange, serverErrors = {}, onEditField, disabled = false }: WeeklyHoursEditorProps) {
  const clientErrors = validateWeeklyHours(value)

  const update = (day: DayOfWeek, next: DayDraft, paths: string[]) => {
    onChange({ ...value, [day]: next })
    for (const path of paths) onEditField?.(path)
  }

  return (
    <div className="divide-y divide-slate-200 rounded border border-slate-200 bg-white">
      {DAYS_OF_WEEK.map((day) => (
        <DayRow
          key={day}
          day={day}
          hours={value[day]}
          opensError={clientErrors[day]?.opensAt ?? serverErrors[fieldPath(day, 'opensAt')]}
          closesError={clientErrors[day]?.closesAt ?? serverErrors[fieldPath(day, 'closesAt')]}
          rowError={rowServerError(day, value[day], serverErrors)}
          disabled={disabled}
          onChange={(next) => update(day, next, [dayPath(day), fieldPath(day, 'opensAt'), fieldPath(day, 'closesAt')])}
        />
      ))}
    </div>
  )
}

/**
 * Server message for a whole row. A closed day shows no time inputs, so a server error addressed to one of its
 * times goes on the row too instead of being lost.
 */
function rowServerError(day: DayOfWeek, hours: DayDraft, serverErrors: Record<string, string>): string | undefined {
  const own = serverErrors[dayPath(day)]
  if (!hours.closed) return own
  return own ?? serverErrors[fieldPath(day, 'opensAt')] ?? serverErrors[fieldPath(day, 'closesAt')]
}

type DayRowProps = {
  day: DayOfWeek
  hours: DayDraft
  opensError?: string
  closesError?: string
  rowError?: string
  disabled: boolean
  onChange: (next: DayDraft) => void
}

function DayRow({ day, hours, opensError, closesError, rowError, disabled, onChange }: DayRowProps) {
  const id = useId()
  const nameId = `${id}-name`
  const rowErrorId = `${id}-row-error`

  return (
    <div
      role="group"
      aria-labelledby={nameId}
      aria-describedby={rowError ? rowErrorId : undefined}
      className="flex flex-wrap items-start gap-x-6 gap-y-2 px-4 py-3"
    >
      <span id={nameId} className="w-28 pt-1.5 text-sm font-medium text-slate-800">
        {DAY_NAME[day]}
      </span>
      <label className="flex items-center gap-2 pt-1.5 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={hours.closed}
          disabled={disabled}
          onChange={(event) => onChange(setDayClosed(hours, event.target.checked))}
        />
        Closed
      </label>
      {!hours.closed && (
        <>
          <TimeField
            label="Opens"
            minutes={hours.opens}
            error={opensError}
            errorId={`${id}-opens-error`}
            disabled={disabled}
            onChange={(opens) => onChange({ ...hours, opens })}
          />
          <TimeField
            label="Closes"
            minutes={hours.closes}
            error={closesError}
            errorId={`${id}-closes-error`}
            disabled={disabled}
            onChange={(closes) => onChange({ ...hours, closes })}
          />
        </>
      )}
      {rowError && (
        <p id={rowErrorId} role="alert" className="w-full text-xs text-red-700">
          {rowError}
        </p>
      )}
    </div>
  )
}

type TimeFieldProps = {
  label: string
  minutes: number | null
  error?: string
  errorId: string
  disabled: boolean
  onChange: (minutes: number | null) => void
}

function TimeField({ label, minutes, error, errorId, disabled, onChange }: TimeFieldProps) {
  const id = useId()
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="text-sm text-slate-700">
          {label}
        </label>
        <input
          id={id}
          type="time"
          step={900}
          value={minutes === null ? '' : formatTime(minutes)}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(parseTime(event.target.value))}
          className={`rounded border px-2 py-1 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 ${
            error ? 'border-red-600 focus-visible:outline-red-600' : 'border-slate-300 focus-visible:outline-slate-500'
          }`}
        />
      </div>
      {error && (
        <p id={errorId} className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
