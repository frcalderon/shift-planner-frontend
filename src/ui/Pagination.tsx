import { Button } from './Button'

export type PaginationProps = {
  /** Current page, 0-based (as the API). */
  page: number
  totalPages: number
  onPageChange: (page: number) => void
  /** Disables the controls while the next page loads. */
  disabled?: boolean
}

/** Previous/next controls with a "Page X of Y" label (shown 1-based). Renders nothing for a single page. */
export function Pagination({ page, totalPages, onPageChange, disabled = false }: PaginationProps) {
  if (totalPages <= 1) return null
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3">
      <Button variant="secondary" disabled={disabled || page <= 0} onClick={() => onPageChange(page - 1)}>
        Previous
      </Button>
      <span aria-live="polite" className="text-sm text-slate-600">
        Page {page + 1} of {totalPages}
      </span>
      <Button variant="secondary" disabled={disabled || page >= totalPages - 1} onClick={() => onPageChange(page + 1)}>
        Next
      </Button>
    </nav>
  )
}
