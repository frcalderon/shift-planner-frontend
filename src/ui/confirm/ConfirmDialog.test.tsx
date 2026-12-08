import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/render'
import { ConfirmDialog } from './ConfirmDialog'
import { useConfirm } from './useConfirm'

function Dialog(props: Partial<React.ComponentProps<typeof ConfirmDialog>> = {}) {
  return (
    <ConfirmDialog
      title="Delete store?"
      message="It will be gone."
      confirmLabel="Delete"
      destructive
      onConfirm={() => {}}
      onCancel={() => {}}
      {...props}
    />
  )
}

describe('ConfirmDialog accessibility', () => {
  it('is a modal alert dialog labelled by its title and described by its message', () => {
    render(<Dialog />)
    const dialog = screen.getByRole('alertdialog', { name: 'Delete store?' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription('It will be gone.')
  })

  it('moves focus to Cancel on open', () => {
    render(<Dialog />)
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })

  it('traps focus: Tab and Shift+Tab wrap inside the dialog', async () => {
    const user = userEvent.setup()
    render(
      <>
        <button>Outside</button>
        <Dialog />
      </>,
    )
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    const confirm = screen.getByRole('button', { name: 'Delete' })
    expect(cancel).toHaveFocus()
    await user.tab()
    expect(confirm).toHaveFocus()
    await user.tab()
    expect(cancel).toHaveFocus()
    await user.tab({ shift: true })
    expect(confirm).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Outside' })).not.toHaveFocus()
  })

  it('cancels with Escape', async () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    render(<Dialog onCancel={onCancel} onConfirm={onConfirm} />)
    await userEvent.setup().keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('calls onConfirm from the confirm button', async () => {
    const onConfirm = vi.fn()
    render(<Dialog onConfirm={onConfirm} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})

function Asker({ onAnswer }: { onAnswer: (answer: boolean) => void }) {
  const confirm = useConfirm()
  return <button onClick={async () => onAnswer(await confirm({ title: 'Sure?', confirmLabel: 'Yes' }))}>Ask</button>
}

describe('useConfirm', () => {
  it('resolves true on confirm and returns focus to the trigger', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<Asker onAnswer={onAnswer} />)
    const trigger = screen.getByRole('button', { name: 'Ask' })
    await user.click(trigger)
    await user.click(await screen.findByRole('button', { name: 'Yes' }))
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(true))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
  })

  it('resolves false on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup()
    const onAnswer = vi.fn()
    renderWithProviders(<Asker onAnswer={onAnswer} />)
    const trigger = screen.getByRole('button', { name: 'Ask' })
    await user.click(trigger)
    await screen.findByRole('alertdialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(false))
    expect(trigger).toHaveFocus()
  })

  it('throws outside a ConfirmProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Asker onAnswer={() => {}} />)).toThrow(/ConfirmProvider/)
  })
})
