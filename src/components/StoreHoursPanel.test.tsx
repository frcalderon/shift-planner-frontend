import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { StateProvider } from '../state/context'
import { renderWithProviders } from '../test/render'
import { StoreHoursPanel } from './StoreHoursPanel'

describe('StoreHoursPanel', () => {
  beforeEach(() => localStorage.clear())

  it('shows disabled, empty time inputs for a closed day (Sunday)', () => {
    renderWithProviders(<StoreHoursPanel />, { wrappers: [StateProvider] })
    const opening = screen.getByLabelText('Opening time for sunday')
    const closing = screen.getByLabelText('Closing time for sunday')
    expect(opening).toBeDisabled()
    expect(opening).toHaveValue('')
    expect(closing).toBeDisabled()
    expect(closing).toHaveValue('')
    expect(screen.getByLabelText('Opening time for monday')).toHaveValue('09:30')
  })

  it('reopening a closed day restores the default hours', async () => {
    const user = userEvent.setup()
    renderWithProviders(<StoreHoursPanel />, { wrappers: [StateProvider] })
    const sundayRow = screen.getByText('Sunday').parentElement!
    await user.click(sundayRow.querySelector('input[type=checkbox]')!)
    expect(screen.getByLabelText('Opening time for sunday')).toHaveValue('09:30')
    expect(screen.getByLabelText('Closing time for sunday')).toHaveValue('21:00')
  })
})
