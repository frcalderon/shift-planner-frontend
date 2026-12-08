import type { StoreRequest } from '../../api/types'

/** Limits of the API (`StoreRequest`). */
export const NAME_MAX = 100
export const ADDRESS_MAX = 255

export type StoreFormValues = { name: string; address: string }
export type StoreFormErrors = { name?: string; address?: string }

/**
 * Mirrors the backend rules: `name` required, not blank, 1–100 characters; `address` optional, and when present
 * not blank, 1–255 characters. A blank address field means "no address" (sent as `null`). Values are trimmed.
 */
export function validateStoreForm(values: StoreFormValues): { errors: StoreFormErrors; request?: StoreRequest } {
  const name = values.name.trim()
  const address = values.address.trim()
  const errors: StoreFormErrors = {}
  if (!name) errors.name = 'Name is required.'
  else if (name.length > NAME_MAX) errors.name = `Name must be at most ${NAME_MAX} characters.`
  if (address.length > ADDRESS_MAX) errors.address = `Address must be at most ${ADDRESS_MAX} characters.`
  if (errors.name || errors.address) return { errors }
  return { errors, request: { name, address: address || null } }
}
