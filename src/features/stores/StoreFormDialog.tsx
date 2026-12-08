import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../api/errorMessages'
import { hasStatus } from '../../api/errors'
import { useServerFieldErrors } from '../../api/formErrors'
import type { Store } from '../../api/types'
import { Button } from '../../ui/Button'
import { FormError } from '../../ui/FormError'
import { Modal } from '../../ui/Modal'
import { TextField } from '../../ui/TextField'
import { useCreateStore, useUpdateStore } from './api'
import { ADDRESS_MAX, NAME_MAX, validateStoreForm, type StoreFormErrors } from './validation'

type Props = {
  /** The store to edit; omit to create one. */
  store?: Store
  onClose: () => void
  onSaved: (store: Store) => void
}

/** Create/edit form in a modal. Client validation mirrors the API; server field errors show next to their input. */
export function StoreFormDialog({ store, onClose, onSaved }: Props) {
  const [name, setName] = useState(store?.name ?? '')
  const [address, setAddress] = useState(store?.address ?? '')
  const [clientErrors, setClientErrors] = useState<StoreFormErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const server = useServerFieldErrors()
  const create = useCreateStore()
  const update = useUpdateStore()
  const saving = create.isPending || update.isPending
  const title = store ? 'Edit store' : 'New store'

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const { errors, request } = validateStoreForm({ name, address })
    setClientErrors(errors)
    setFormError(null)
    server.clear()
    if (!request) return

    const options = {
      onSuccess: onSaved,
      onError: (error: unknown) => {
        // 412 is reported by the global handler (toast + refetch); other non-field problems go in the banner.
        if (!server.apply(error) && !hasStatus(error, 412)) setFormError(errorMessage(error))
      },
    }
    // The version is read at submit time: after a 412 the refetched store carries the new one.
    if (store) update.mutate({ id: store.id, version: store.version, body: request }, options)
    else create.mutate(request, options)
  }

  return (
    <Modal title={title} onClose={() => !saving && onClose()}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError message={formError} />
        <TextField
          label="Name"
          required
          maxLength={NAME_MAX + 50}
          autoComplete="off"
          value={name}
          error={clientErrors.name ?? server.errors.name}
          onChange={(event) => {
            setName(event.target.value)
            setClientErrors((current) => ({ ...current, name: undefined }))
            server.clear('name')
          }}
        />
        <TextField
          label="Address"
          hint="Optional."
          maxLength={ADDRESS_MAX + 50}
          autoComplete="off"
          value={address}
          error={clientErrors.address ?? server.errors.address}
          onChange={(event) => {
            setAddress(event.target.value)
            setClientErrors((current) => ({ ...current, address: undefined }))
            server.clear('address')
          }}
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {store ? 'Save changes' : 'Create store'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
