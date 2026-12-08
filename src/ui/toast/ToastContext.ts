import { createContext } from 'react'

export type ToastKind = 'success' | 'error' | 'info'

export type ToastOptions = {
  /** Showing a toast with the id of a visible one replaces it (avoids piling up identical messages). */
  id?: string
  /** Auto-dismiss delay; defaults to 5 s (8 s for errors). */
  durationMs?: number
}

export type ToastApi = {
  success: (message: string, options?: ToastOptions) => string
  error: (message: string, options?: ToastOptions) => string
  info: (message: string, options?: ToastOptions) => string
  dismiss: (id: string) => void
}

export const ToastContext = createContext<ToastApi | null>(null)
