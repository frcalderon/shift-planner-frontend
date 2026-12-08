import { useContext } from 'react'
import { ConfirmContext, type ConfirmFn } from './ConfirmContext'

/**
 *     const confirm = useConfirm()
 *     if (await confirm({ title: 'Delete store?', message: '…', confirmLabel: 'Delete', destructive: true })) { … }
 */
export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside <ConfirmProvider>')
  return confirm
}
