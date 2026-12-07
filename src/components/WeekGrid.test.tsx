import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { INITIAL_STATE } from '../state/reducer'
import { saveState } from '../state/storage'
import { StateProvider } from '../state/context'
import { renderWithProviders } from '../test/render'
import type { AppState, WeeklyHours } from '../domain/types'
import { WeekGrid } from './WeekGrid'

const worker = { id: 'w1', name: 'Ana', color: '#ef4444' }

function renderGrid(store: WeeklyHours) {
  const state: AppState = { ...INITIAL_STATE, store, workers: [worker] }
  saveState(state)
  return renderWithProviders(<WeekGrid activeWorkerId="w1" />, { wrappers: [StateProvider] })
}

const open = { closed: false, opens: 600, closes: 1080 } as const

describe('WeekGrid', () => {
  beforeEach(() => localStorage.clear())

  it('ignores closed days when computing the time axis', () => {
    // Open days 10:00-18:00; the closed day carries no hours, so it cannot widen the axis.
    renderGrid({ 1: open, 2: { closed: true }, 3: open, 4: open, 5: open, 6: open, 7: open })
    expect(screen.getByText('10:00')).toBeInTheDocument()
    expect(screen.getByText('17:00')).toBeInTheDocument()
    expect(screen.queryByText('09:00')).not.toBeInTheDocument()
    expect(screen.queryByText('18:00')).not.toBeInTheDocument()
    expect(screen.getAllByText('Closed')).toHaveLength(1)
  })

  it('falls back to a default axis when every day is closed', () => {
    const closed = { closed: true } as const
    renderGrid({ 1: closed, 2: closed, 3: closed, 4: closed, 5: closed, 6: closed, 7: closed })
    expect(screen.getAllByText('Closed')).toHaveLength(7)
    expect(screen.getByText('10:00')).toBeInTheDocument()
  })
})
