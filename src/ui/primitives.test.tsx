import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Button } from './Button'
import { EmptyState } from './EmptyState'
import { ErrorState } from './ErrorState'
import { FormError } from './FormError'
import { LoadingState } from './LoadingState'
import { Pagination } from './Pagination'
import { TextField } from './TextField'

describe('Button', () => {
  it('does not submit forms unless type="submit"', async () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <Button>Plain</Button>
        <Button type="submit">Send</Button>
      </form>,
    )
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Plain' }))
    expect(onSubmit).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('is disabled and busy while loading, keeping its name', async () => {
    const onClick = vi.fn()
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Save' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')
    await userEvent.setup().click(button)
    expect(onClick).not.toHaveBeenCalled()
  })
})

describe('TextField', () => {
  it('links label, hint and error to the input', () => {
    render(<TextField label="Name" hint="Max 100." error="Name is required." required />)
    const input = screen.getByRole('textbox', { name: 'Name' })
    expect(input).toBeInvalid()
    expect(input).toHaveAccessibleDescription('Name is required. Max 100.')
  })

  it('is valid and undescribed without error or hint', () => {
    render(<TextField label="Name" />)
    const input = screen.getByRole('textbox', { name: 'Name' })
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).not.toHaveAttribute('aria-describedby')
  })
})

describe('FormError', () => {
  it('shows an alert, or nothing without a message', () => {
    const { rerender } = render(<FormError message="Nope" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Nope')
    rerender(<FormError message={null} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('Pagination', () => {
  it('shows a 1-based label and reports 0-based pages', async () => {
    const onPageChange = vi.fn()
    render(<Pagination page={1} totalPages={3} onPageChange={onPageChange} />)
    const user = userEvent.setup()
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))
    await user.click(screen.getByRole('button', { name: 'Previous' }))
    expect(onPageChange.mock.calls).toEqual([[2], [0]])
  })

  it('disables the ends', () => {
    const { rerender } = render(<Pagination page={0} totalPages={2} onPageChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    rerender(<Pagination page={1} totalPages={2} onPageChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('renders nothing for a single page', () => {
    render(<Pagination page={0} totalPages={1} onPageChange={() => {}} />)
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})

describe('states', () => {
  it('EmptyState shows title, description and action', () => {
    render(<EmptyState title="Nothing" description="Add one." action={<button>Add</button>} />)
    expect(screen.getByRole('heading', { name: 'Nothing' })).toBeInTheDocument()
    expect(screen.getByText('Add one.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument()
  })

  it('LoadingState announces itself as a status', () => {
    render(<LoadingState label="Loading things…" />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading things…')
  })

  it('ErrorState retries', async () => {
    const onRetry = vi.fn()
    render(<ErrorState message="Boom" onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Boom')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
