import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/render'
import { Modal } from './Modal'
import { useConfirm } from './confirm'

function Nested() {
  const [outer, setOuter] = useState(false)
  const [inner, setInner] = useState(false)
  return (
    <>
      <button onClick={() => setOuter(true)}>Open outer</button>
      {outer && (
        <Modal title="Outer" onClose={() => setOuter(false)}>
          <button onClick={() => setInner(true)}>Open inner</button>
          <button>Outer other</button>
        </Modal>
      )}
      {inner && (
        <Modal title="Inner" onClose={() => setInner(false)}>
          <button>Inner a</button>
          <button>Inner b</button>
        </Modal>
      )}
    </>
  )
}

describe('nested modals', () => {
  it('Escape closes only the top-most and focus returns inside the parent', async () => {
    const user = userEvent.setup()
    render(<Nested />)
    await user.click(screen.getByRole('button', { name: 'Open outer' }))
    const opener = screen.getByRole('button', { name: 'Open inner' })
    await user.click(opener)
    expect(screen.getByRole('dialog', { name: 'Inner' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Inner' })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Outer' })).toBeInTheDocument()
    expect(opener).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('Tab cycles within the top-most modal only', async () => {
    const user = userEvent.setup()
    render(<Nested />)
    await user.click(screen.getByRole('button', { name: 'Open outer' }))
    await user.click(screen.getByRole('button', { name: 'Open inner' }))
    const a = screen.getByRole('button', { name: 'Inner a' })
    const b = screen.getByRole('button', { name: 'Inner b' })
    expect(a).toHaveFocus()
    await user.tab()
    expect(b).toHaveFocus()
    await user.tab()
    expect(a).toHaveFocus()
    await user.tab({ shift: true })
    expect(b).toHaveFocus()
  })

  it('locks body scroll until the last modal closes', async () => {
    document.body.style.overflow = 'auto'
    const user = userEvent.setup()
    render(<Nested />)
    await user.click(screen.getByRole('button', { name: 'Open outer' }))
    expect(document.body.style.overflow).toBe('hidden')
    await user.click(screen.getByRole('button', { name: 'Open inner' }))
    await user.keyboard('{Escape}')
    expect(document.body.style.overflow).toBe('hidden')
    await user.keyboard('{Escape}')
    expect(document.body.style.overflow).toBe('auto')
    document.body.style.overflow = ''
  })
})

describe('concurrent confirm()', () => {
  it('resolves the first question false when a second one opens', async () => {
    const answers: [string, boolean][] = []
    function Asker() {
      const confirm = useConfirm()
      return (
        <button
          onClick={() => {
            void confirm({ title: 'First' }).then((a) => answers.push(['first', a]))
            void confirm({ title: 'Second' }).then((a) => answers.push(['second', a]))
          }}
        >
          Ask
        </button>
      )
    }
    const user = userEvent.setup()
    renderWithProviders(<Asker />)
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    await user.click(await screen.findByRole('button', { name: 'Confirm' }))
    await vi.waitFor(() => expect(answers).toEqual([['first', false], ['second', true]]))
  })
})
