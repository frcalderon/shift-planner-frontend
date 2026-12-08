import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ToastContext, type ToastApi, type ToastKind, type ToastOptions } from './ToastContext'

export const DEFAULT_DURATION_MS = 5_000
export const ERROR_DURATION_MS = 8_000

type ToastItem = { id: string; kind: ToastKind; message: string; durationMs: number }

const STYLES: Record<ToastKind, string> = {
  success: 'border-green-600 bg-green-50 text-green-900',
  error: 'border-red-600 bg-red-50 text-red-900',
  info: 'border-slate-500 bg-white text-slate-900',
}

/**
 * Renders notifications in a labelled region and exposes them through `useToast()`. Each toast is its own live
 * region (`alert` for errors, `status` otherwise), so the region itself is not live: nesting both announced twice.
 * Toasts dismiss themselves (the timer pauses while hovered or focused) and can be closed by hand.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const counter = useRef(0)

  const dismiss = useCallback((id: string) => setToasts((current) => current.filter((toast) => toast.id !== id)), [])

  const api = useMemo<ToastApi>(() => {
    const show = (kind: ToastKind) => (message: string, options: ToastOptions = {}) => {
      const id = options.id ?? `toast-${++counter.current}`
      const durationMs = options.durationMs ?? (kind === 'error' ? ERROR_DURATION_MS : DEFAULT_DURATION_MS)
      setToasts((current) => [...current.filter((toast) => toast.id !== id), { id, kind, message, durationMs }])
      return id
    }
    return { success: show('success'), error: show('error'), info: show('info'), dismiss }
  }, [dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
      >
        {toasts.map((toast) => (
          <Toast key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function Toast({ toast, onDismiss }: { toast: ToastItem; onDismiss: (id: string) => void }) {
  // Hover and focus pause independently: leaving the pointer must not resume the timer while focus is still inside.
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const paused = hovered || focused

  // The timer restarts when the toast is replaced (same id, new content) or after a pause.
  useEffect(() => {
    if (paused) return
    const timer = setTimeout(() => onDismiss(toast.id), toast.durationMs)
    return () => clearTimeout(timer)
  }, [paused, toast, onDismiss])

  return (
    <div
      role={toast.kind === 'error' ? 'alert' : 'status'}
      className={`pointer-events-auto flex items-start gap-2 rounded border-l-4 px-3 py-2 text-sm shadow ${STYLES[toast.kind]}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        // Focus moving between elements inside the toast is not leaving it.
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
    >
      <p className="flex-1">{toast.message}</p>
      <button
        type="button"
        aria-label="Dismiss notification"
        className="rounded px-1 leading-none hover:bg-black/10"
        onClick={() => onDismiss(toast.id)}
      >
        ×
      </button>
    </div>
  )
}
