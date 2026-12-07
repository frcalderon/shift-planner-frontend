import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { StateProvider } from '../state/context'
import { renderWithProviders } from '../test/render'
import { WorkerList } from './WorkerList'

function renderWorkerList() {
  return renderWithProviders(<WorkerList activeWorkerId={null} onSelect={() => {}} />, { wrappers: [StateProvider] })
}

describe('WorkerList', () => {
  it('adds a worker with contract hours', async () => {
    const user = userEvent.setup()
    renderWorkerList()

    expect(screen.getByText('No workers yet.')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('Name'), 'Ana')
    await user.type(screen.getByLabelText('Contract hours (optional)'), '30')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByRole('button', { name: /^Ana/ })).toHaveTextContent('Ana(30h)')
    expect(screen.queryByText('No workers yet.')).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('Name')).toHaveValue('')
  })

  it('ignores a blank name', async () => {
    const user = userEvent.setup()
    renderWorkerList()

    await user.type(screen.getByPlaceholderText('Name'), '   ')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByText('No workers yet.')).toBeInTheDocument()
  })

  it('renames a worker on double-click and Enter', async () => {
    const user = userEvent.setup()
    renderWorkerList()

    await user.type(screen.getByPlaceholderText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.dblClick(screen.getByRole('button', { name: 'Ana' }))

    const input = screen.getByDisplayValue('Ana')
    await user.clear(input)
    await user.type(input, 'Ana Smith{Enter}')

    expect(screen.getByRole('button', { name: 'Ana Smith' })).toBeInTheDocument()
    expect(screen.queryByDisplayValue('Ana Smith')).not.toBeInTheDocument()
  })
})
