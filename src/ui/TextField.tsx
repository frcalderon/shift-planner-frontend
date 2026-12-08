import { useId, type InputHTMLAttributes } from 'react'

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'aria-invalid'> & {
  label: string
  /** Error message: shown under the input, linked with `aria-describedby`, and marks the input `aria-invalid`. */
  error?: string
  hint?: string
}

/** Labelled text input with an optional hint and error. */
export function TextField({ label, error, hint, id, className = '', required, ...rest }: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`
  const hintId = `${inputId}-hint`
  const describedBy = [error ? errorId : null, hint ? hintId : null, rest['aria-describedby']].filter(Boolean).join(' ')

  return (
    <div className="space-y-1">
      <label htmlFor={inputId} className="block text-sm font-medium text-slate-700">
        {label}
        {required && (
          <span aria-hidden="true" className="text-red-600">
            {' '}
            *
          </span>
        )}
      </label>
      <input
        {...rest}
        id={inputId}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`block w-full rounded border px-2 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 ${
          error ? 'border-red-600 focus-visible:outline-red-600' : 'border-slate-300 focus-visible:outline-slate-500'
        } ${className}`}
      />
      {hint && (
        <p id={hintId} className="text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
