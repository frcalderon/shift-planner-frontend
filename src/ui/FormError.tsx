/** Banner for a problem that is not tied to one field (a rejected request, a conflict). Renders nothing without a message. */
export function FormError({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <div role="alert" className="rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">
      {message}
    </div>
  )
}
