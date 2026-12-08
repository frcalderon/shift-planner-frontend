import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from './ConfirmDialog'
import { ConfirmContext, type ConfirmFn, type ConfirmOptions } from './ConfirmContext'

type Pending = { options: ConfirmOptions; resolve: (answer: boolean) => void }

/** Renders the confirmation dialog for `useConfirm()`. One question at a time: a new one cancels the previous. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null)
  const pendingRef = useRef<Pending | null>(null)

  const settle = useCallback((answer: boolean) => {
    pendingRef.current?.resolve(answer)
    pendingRef.current = null
    setPending(null)
  }, [])

  const confirm = useCallback<ConfirmFn>((options) => {
    pendingRef.current?.resolve(false)
    return new Promise<boolean>((resolve) => {
      const next = { options, resolve }
      pendingRef.current = next
      setPending(next)
    })
  }, [])

  // Unmounting with a question open counts as "no".
  useEffect(() => () => pendingRef.current?.resolve(false), [])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <ConfirmDialog
          {...pending.options}
          onConfirm={() => settle(true)}
          onCancel={() => settle(false)}
        />
      )}
    </ConfirmContext.Provider>
  )
}
