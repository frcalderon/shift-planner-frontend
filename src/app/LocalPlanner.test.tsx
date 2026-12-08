import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { dragInColumn } from '../test/pointer'
import { renderWithProviders } from '../test/render'
import { LocalPlanner } from './LocalPlanner'

// Smoke test of the adapter between the controlled grid and the local reducer (retired in #19).
// The initial store is open 09:30-21:00 on Monday, so the axis starts at 09:30 and a cell is 20 px.
const y = (minute: number) => ((minute - 570) / 15) * 20 + 5

describe('LocalPlanner', () => {
  it('asks for a worker before painting', () => {
    renderWithProviders(<LocalPlanner />)
    expect(screen.getByText('Add and select a worker to start painting their schedule.')).toBeInTheDocument()
  })

  it('paints, moves and deletes shifts through the grid intents', async () => {
    const user = userEvent.setup()
    renderWithProviders(<LocalPlanner />)
    await user.type(screen.getByPlaceholderText('Name'), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Add' }))

    const monday = screen.getByRole('group', { name: 'Monday' })
    dragInColumn(monday, y(600), { via: [y(630)] })
    expect(within(monday).getByText(/10:00 – 10:45/)).toBeInTheDocument()

    const block = monday.querySelector<HTMLElement>('[data-drag-role="move"]') as HTMLElement
    dragInColumn(monday, 100, { target: block, via: [140] }) // two cells down
    expect(within(monday).getByText(/10:30 – 11:15/)).toBeInTheDocument()

    const resizeEnd = monday.querySelector<HTMLElement>('[data-drag-role="resize-end"]') as HTMLElement
    dragInColumn(monday, y(675), { target: resizeEnd, via: [y(720)] })
    expect(within(monday).getByText(/10:30 – 12:15/)).toBeInTheDocument()

    await user.click(within(monday).getByRole('button', { name: 'Delete shift for Ana' }))
    expect(within(monday).queryByText('Ana')).not.toBeInTheDocument()
  })
})
