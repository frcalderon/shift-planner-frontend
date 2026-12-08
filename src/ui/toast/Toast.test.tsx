import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from './ToastProvider'
import { useToast } from './useToast'

function Buttons() {
  const toast = useToast()
  return (
    <>
      <button onClick={() => toast.success('Saved')}>success</button>
      <button onClick={() => toast.error('Failed')}>error</button>
      <button onClick={() => toast.info('FYI', { id: 'same' })}>info</button>
      <button onClick={() => toast.info('FYI again', { id: 'same' })}>info2</button>
    </>
  )
}

const setup = (user = userEvent.setup()) => {
  render(
    <ToastProvider>
      <Buttons />
    </ToastProvider>,
  )
  return user
}

afterEach(() => vi.useRealTimers())

describe('toasts', () => {
  it('renders in a labelled region (not live itself), with alert for errors and status otherwise', async () => {
    const user = setup()
    await user.click(screen.getByText('success'))
    await user.click(screen.getByText('error'))
    const region = screen.getByRole('region', { name: 'Notifications' })
    // Only the toasts are live regions: a live region around them would announce every message twice.
    expect(region).not.toHaveAttribute('aria-live')
    expect(region.querySelectorAll('[aria-live]')).toHaveLength(0)
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    expect(screen.getByRole('alert')).toHaveTextContent('Failed')
    expect(region).toContainElement(screen.getByRole('alert'))
  })

  it('can be dismissed by hand', async () => {
    const user = setup()
    await user.click(screen.getByText('success'))
    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }))
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('replaces a toast that reuses an id', async () => {
    const user = setup()
    await user.click(screen.getByText('info'))
    await user.click(screen.getByText('info2'))
    expect(screen.queryByText('FYI')).not.toBeInTheDocument()
    expect(screen.getAllByText('FYI again')).toHaveLength(1)
  })

  it('dismisses itself after a while (errors stay longer)', () => {
    vi.useFakeTimers()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    setup(user)
    act(() => {
      screen.getByText('success').click()
      screen.getByText('error').click()
    })
    expect(screen.getByText('Saved')).toBeInTheDocument()
    act(() => void vi.advanceTimersByTime(5_000))
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
    expect(screen.getByText('Failed')).toBeInTheDocument()
    act(() => void vi.advanceTimersByTime(3_000))
    expect(screen.queryByText('Failed')).not.toBeInTheDocument()
  })

  it('pauses auto-dismiss while hovered', () => {
    vi.useFakeTimers()
    setup()
    act(() => screen.getByText('success').click())
    fireEvent.mouseEnter(screen.getByRole('status'))
    act(() => void vi.advanceTimersByTime(20_000))
    expect(screen.getByText('Saved')).toBeInTheDocument()
    fireEvent.mouseLeave(screen.getByRole('status'))
    act(() => void vi.advanceTimersByTime(5_000))
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('keeps hover and focus pauses independent', () => {
    vi.useFakeTimers()
    setup()
    act(() => screen.getByText('success').click())
    const toast = screen.getByRole('status')
    const dismiss = screen.getByRole('button', { name: 'Dismiss notification' })
    fireEvent.mouseEnter(toast)
    act(() => dismiss.focus())
    // The pointer leaves but focus is still inside: still paused.
    fireEvent.mouseLeave(toast)
    act(() => void vi.advanceTimersByTime(20_000))
    expect(screen.getByText('Saved')).toBeInTheDocument()
    // Focus leaves too: the timer restarts.
    act(() => dismiss.blur())
    act(() => void vi.advanceTimersByTime(5_000))
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('keeps a hover pause when focus leaves', () => {
    vi.useFakeTimers()
    setup()
    act(() => screen.getByText('success').click())
    const toast = screen.getByRole('status')
    const dismiss = screen.getByRole('button', { name: 'Dismiss notification' })
    act(() => dismiss.focus())
    fireEvent.mouseEnter(toast)
    act(() => dismiss.blur())
    act(() => void vi.advanceTimersByTime(20_000))
    expect(screen.getByText('Saved')).toBeInTheDocument()
    fireEvent.mouseLeave(toast)
    act(() => void vi.advanceTimersByTime(5_000))
    expect(screen.queryByText('Saved')).not.toBeInTheDocument()
  })

  it('throws a clear error without a provider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Buttons />)).toThrow(/ToastProvider/)
  })
})
