import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useToast } from '../ui/toast'
import { createQueryClient } from './queryClient'

// Loaded on demand and only in development (the branch is removed from production builds); not in tests.
const Devtools =
  import.meta.env.DEV && import.meta.env.MODE !== 'test'
  ? lazy(() => import('@tanstack/react-query-devtools').then((m) => ({ default: m.ReactQueryDevtools })))
  : null

/** Provides the QueryClient; its global error handlers show toasts (needs `ToastProvider` above). */
export function QueryProvider({ children }: { children: ReactNode }) {
  const toast = useToast()
  // The toast API is stable (memoized by `ToastProvider`), so the client can capture it once.
  const [client] = useState(() =>
    createQueryClient(({ kind, message, id }) => toast[kind](message, id ? { id } : undefined)),
  )

  return (
    <QueryClientProvider client={client}>
      {children}
      {Devtools && (
        <Suspense fallback={null}>
          <Devtools initialIsOpen={false} />
        </Suspense>
      )}
    </QueryClientProvider>
  )
}
