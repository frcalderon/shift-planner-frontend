import { useId, useRef, type ReactNode } from 'react'
import { Button } from '../Button'
import { Modal } from '../Modal'

export type ConfirmDialogProps = {
  title: string
  message?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** Styles the confirm button as destructive (delete). */
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Modal that asks for a yes/no answer. Focus starts on Cancel, so Enter never confirms a destructive action by accident. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const messageId = useId()
  return (
    <Modal
      title={title}
      role="alertdialog"
      onClose={onCancel}
      initialFocusRef={cancelRef}
      describedBy={message ? messageId : undefined}
    >
      {message && (
        <div id={messageId} className="text-sm text-slate-600">
          {message}
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button ref={cancelRef} variant="secondary" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
