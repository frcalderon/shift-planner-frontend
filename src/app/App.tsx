import { useState } from 'react'
import { RouterProvider } from 'react-router'
import { ConfirmProvider } from '../ui/confirm'
import { ToastProvider } from '../ui/toast'
import { QueryProvider } from './QueryProvider'
import { createAppRouter } from './routes'

/**
 * The router is created on first render, i.e. after login, once keycloak-js has removed the OIDC
 * callback parameters from the URL, so the router never sees them.
 */
export function App() {
  const [router] = useState(createAppRouter)
  return (
    <ToastProvider>
      <QueryProvider>
        <ConfirmProvider>
          <RouterProvider router={router} />
        </ConfirmProvider>
      </QueryProvider>
    </ToastProvider>
  )
}
