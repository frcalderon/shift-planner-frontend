import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { WeeklyHoursEditor } from './WeeklyHoursEditor'
import { allClosed, type WeeklyHoursDraft } from './weeklyHours'

const open = (opens: number | null, closes: number | null) => ({ closed: false as const, opens, closes })

function Harness({
  initial,
  onChange,
  serverErrors,
  onEditField,
  disabled,
}: {
  initial: WeeklyHoursDraft
  onChange?: (value: WeeklyHoursDraft) => void
  serverErrors?: Record<string, string>
  onEditField?: (path: string) => void
  disabled?: boolean
}) {
  const [value, setValue] = useState(initial)
  return (
    <WeeklyHoursEditor
      value={value}
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
      serverErrors={serverErrors}
      onEditField={onEditField}
      disabled={disabled}
    />
  )
}

const row = (day: string) => within(screen.getByRole('group', { name: day }))

describe('WeeklyHoursEditor', () => {
  it('renders seven rows Monday to Sunday with time inputs on a 15-minute step', () => {
    render(<Harness initial={{ ...allClosed(), 1: open(570, 1260) }} />)
    const names = screen.getAllByRole('group').map((group) => group.textContent)
    expect(names.map((text) => text?.replace(/Closed.*/, ''))).toEqual([
      'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
    ])
    const opens = row('Monday').getByLabelText('Opens')
    expect(opens).toHaveValue('09:30')
    expect(opens).toHaveAttribute('type', 'time')
    expect(opens).toHaveAttribute('step', '900')
    expect(row('Monday').getByLabelText('Closes')).toHaveValue('21:00')
    expect(row('Tuesday').queryByLabelText('Opens')).not.toBeInTheDocument()
    expect(row('Tuesday').getByRole('checkbox', { name: 'Closed' })).toBeChecked()
  })

  it('closing a day clears its times; reopening starts from 09:00-17:00', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness initial={{ ...allClosed(), 1: open(570, 1260) }} onChange={onChange} />)
    await user.click(row('Monday').getByRole('checkbox', { name: 'Closed' }))
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ 1: { closed: true } }))
    expect(row('Monday').queryByLabelText('Opens')).not.toBeInTheDocument()

    await user.click(row('Monday').getByRole('checkbox', { name: 'Closed' }))
    expect(row('Monday').getByLabelText('Opens')).toHaveValue('09:00')
    expect(row('Monday').getByLabelText('Closes')).toHaveValue('17:00')
  })

  it('reports the edited times as minutes', () => {
    const onChange = vi.fn()
    render(<Harness initial={{ ...allClosed(), 2: open(540, 1020) }} onChange={onChange} />)
    fireEvent.change(row('Tuesday').getByLabelText('Closes'), { target: { value: '21:15' } })
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ 2: open(540, 1275) }))
  })

  it('shows inline errors for an invalid range, an off-grid time and an empty time', () => {
    render(<Harness initial={{ ...allClosed(), 1: open(600, 540), 2: open(540, 1020), 3: open(540, 1020) }} />)
    const monday = row('Monday').getByLabelText('Closes')
    expect(monday).toBeInvalid()
    expect(monday).toHaveAccessibleDescription('The closing time must be after the opening time.')

    fireEvent.change(row('Tuesday').getByLabelText('Opens'), { target: { value: '09:07' } })
    expect(row('Tuesday').getByText('Use 15-minute steps.')).toBeInTheDocument()

    fireEvent.change(row('Wednesday').getByLabelText('Closes'), { target: { value: '' } })
    expect(row('Wednesday').getByText('Enter a closing time.')).toBeInTheDocument()
  })

  it('shows server errors on the matching row and reports edits so they can be dropped', () => {
    const onEditField = vi.fn()
    render(
      <Harness
        initial={{ ...allClosed(), 3: open(540, 1020) }}
        serverErrors={{ 'days[2].closesAt': 'Times must be on a 15-minute grid.', 'days[4]': 'Duplicate day.' }}
        onEditField={onEditField}
      />,
    )
    expect(row('Wednesday').getByLabelText('Closes')).toHaveAccessibleDescription('Times must be on a 15-minute grid.')
    expect(row('Friday').getByRole('alert')).toHaveTextContent('Duplicate day.')
    expect(row('Thursday').queryByText('Times must be on a 15-minute grid.')).not.toBeInTheDocument()

    fireEvent.change(row('Wednesday').getByLabelText('Closes'), { target: { value: '18:00' } })
    expect(onEditField).toHaveBeenCalledWith('days[2].closesAt')
  })

  it('shows a server error addressed to a time of a closed day on its row, linked with aria-describedby', () => {
    render(
      <Harness
        initial={allClosed()}
        serverErrors={{ 'days[2].opensAt': 'The closing time must be after the opening time.', 'days[4]': 'Duplicate day.' }}
      />,
    )
    const wednesday = screen.getByRole('group', { name: 'Wednesday' })
    expect(wednesday).toHaveTextContent('The closing time must be after the opening time.')
    expect(wednesday).toHaveAccessibleDescription('The closing time must be after the opening time.')
    expect(screen.getByRole('group', { name: 'Friday' })).toHaveAccessibleDescription('Duplicate day.')
    expect(screen.getByRole('group', { name: 'Monday' })).not.toHaveAttribute('aria-describedby')
  })

  it('is usable with the keyboard', async () => {
    const user = userEvent.setup()
    render(<Harness initial={{ ...allClosed(), 1: open(540, 1020) }} />)
    await user.tab()
    expect(row('Monday').getByRole('checkbox', { name: 'Closed' })).toHaveFocus()
    await user.tab()
    expect(row('Monday').getByLabelText('Opens')).toHaveFocus()
    await user.tab()
    expect(row('Monday').getByLabelText('Closes')).toHaveFocus()
    await user.tab()
    expect(row('Tuesday').getByRole('checkbox', { name: 'Closed' })).toHaveFocus()
    await user.keyboard(' ')
    expect(row('Tuesday').getByLabelText('Opens')).toBeInTheDocument()
  })

  it('disables every control', () => {
    render(<Harness initial={{ ...allClosed(), 1: open(540, 1020) }} disabled />)
    for (const control of [...screen.getAllByRole('checkbox'), row('Monday').getByLabelText('Opens')]) {
      expect(control).toBeDisabled()
    }
  })
})
