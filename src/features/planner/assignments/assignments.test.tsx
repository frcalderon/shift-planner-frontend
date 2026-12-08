import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { STALE_VERSION_MESSAGE } from '../../../api/errorMessages'
import type { Employee } from '../../../api/types'
import { QueryProvider } from '../../../app/QueryProvider'
import { routes } from '../../../app/routes'
import { composeWrappers, withAuth, withConfirm, withToasts } from '../../../test/render'
import { server } from '../../../test/server'
import { assignmentHandlers, type AssignmentRequestLog } from '../test/assignmentHandlers'
import { FakeWeekDb } from '../test/fakeWeekDb'
import { ANA, BEN } from '../test/fixtures'
import { overviewHandlers } from '../test/overviewHandlers'

vi.mock('../../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const employee = (id: string, name: string, defaultContractedHours = 40): Employee => ({
  id,
  name,
  email: `${name.split(' ')[0].toLowerCase()}@example.com`,
  defaultContractedHours,
  currentBalance: 0,
  version: 0,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
})

const PATH = '/stores/s1/weeks/2026/50'

function setup({ closed = false, empty = false }: { closed?: boolean; empty?: boolean } = {}) {
  const db = new FakeWeekDb()
  db.employees = [
    employee('e1', 'Ana Lopez'), // already assigned in the default week
    employee('e2', 'Ben Ortiz'), // already assigned
    employee('e3', 'Carla Diaz', 37.5),
    employee('e4', 'Dani Ruiz', 20),
  ]
  if (closed) db.fallback = { ...db.fallback, closed: true }
  if (empty) db.fallback = { ...db.fallback, assignments: [] }
  const log: AssignmentRequestLog[] = []
  server.use(...assignmentHandlers(db, log), ...overviewHandlers(db))
  const router = createMemoryRouter(routes, { initialEntries: [PATH] })
  const Wrapper = composeWrappers([withAuth(), withToasts, withConfirm, QueryProvider])
  render(
    <Wrapper>
      <RouterProvider router={router} />
    </Wrapper>,
  )
  return { db, log, user: userEvent.setup() }
}

const list = () => screen.findByRole('region', { name: 'Assigned employees' })
const openAssign = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: /^Assign employee/ }))
  return screen.findByRole('dialog', { name: 'Assign employee' })
}

describe('assign an employee', () => {
  it('offers only the unassigned employees, filtered by the search box', async () => {
    const { user } = setup()
    const dialog = await openAssign(user)
    expect(await within(dialog).findByRole('radio', { name: /Carla Diaz/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('radio', { name: /Dani Ruiz/ })).toBeInTheDocument()
    expect(within(dialog).queryByRole('radio', { name: /Ana Lopez/ })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('radio', { name: /Ben Ortiz/ })).not.toBeInTheDocument()

    await user.type(within(dialog).getByRole('searchbox', { name: 'Search employees' }), 'dani')
    expect(within(dialog).queryByRole('radio', { name: /Carla Diaz/ })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('radio', { name: /Dani Ruiz/ })).toBeInTheDocument()
  })

  it('prefills the hours with the default of the picked employee and refreshes the overview on success', async () => {
    const { user, db, log } = setup()
    const dialog = await openAssign(user)
    await user.click(await within(dialog).findByRole('radio', { name: /Carla Diaz/ }))
    const hours = within(dialog).getByRole('textbox', { name: /Contracted hours/ })
    expect(hours).toHaveValue('37.50')
    await user.click(within(dialog).getByRole('radio', { name: /Dani Ruiz/ }))
    expect(hours).toHaveValue('20.00')

    await user.clear(hours)
    await user.type(hours, '24')
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(log).toEqual([
      expect.objectContaining({ method: 'POST', body: { employeeId: 'e4', contractedHours: 24 } }),
    ])
    const employees = await list()
    expect(await within(employees).findByRole('button', { name: 'Dani Ruiz' })).toBeInTheDocument()
    expect(within(employees).getByText('24.00 h')).toBeInTheDocument()
    expect(db.overviewRequests.length).toBe(2)
  })

  it('sends no hours when the field is left empty (the server applies the default)', async () => {
    const { user, log } = setup()
    const dialog = await openAssign(user)
    await user.click(await within(dialog).findByRole('radio', { name: /Carla Diaz/ }))
    await user.clear(within(dialog).getByRole('textbox', { name: /Contracted hours/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }))
    await waitFor(() => expect(log).toHaveLength(1))
    expect(log[0].body).toEqual({ employeeId: 'e3' })
    expect(await within(await list()).findByText('37.50 h')).toBeInTheDocument()
  })

  it('asks to choose an employee and validates the hours before sending', async () => {
    const { user, log } = setup()
    const dialog = await openAssign(user)
    await within(dialog).findByRole('radio', { name: /Carla Diaz/ })
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }))
    expect(within(dialog).getByText('Choose an employee.')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('radio', { name: /Carla Diaz/ }))
    const hours = within(dialog).getByRole('textbox', { name: /Contracted hours/ })
    await user.clear(hours)
    await user.type(hours, '1.234')
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }))
    expect(within(dialog).getByText('Use at most 2 decimal places.')).toBeInTheDocument()
    expect(log).toHaveLength(0)
  })

  it('shows a 400 field error next to the hours input', async () => {
    const { user } = setup()
    const dialog = await openAssign(user)
    await user.click(await within(dialog).findByRole('radio', { name: /Carla Diaz/ }))
    const hours = within(dialog).getByRole('textbox', { name: /Contracted hours/ })
    await user.clear(hours)
    await user.type(hours, '200')
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }))
    expect(await within(dialog).findByRole('textbox', { name: /Contracted hours/ })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('dialog', { name: 'Assign employee' })).toBeInTheDocument()
  })

  it('explains a 409 EMPLOYEE_ALREADY_ASSIGNED inline and refreshes the week', async () => {
    const { user, db } = setup()
    const dialog = await openAssign(user)
    await user.click(await within(dialog).findByRole('radio', { name: /Carla Diaz/ }))
    // Another session assigned her in the meantime.
    db.assignEmployee('s1', 2026, 50, db.employees[2])
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }))

    expect(await within(dialog).findByText('This employee is already assigned to the store for that week.')).toBeInTheDocument()
    // The refetch brings her into the list, so the picker no longer offers her.
    await waitFor(() => expect(within(dialog).queryByRole('radio', { name: /Carla Diaz/ })).not.toBeInTheDocument())
    expect(db.overviewRequests.length).toBe(2)
  })

  it('toasts a 409 WEEK_CLOSED and closes the dialog', async () => {
    const { user, db } = setup()
    const dialog = await openAssign(user)
    await user.click(await within(dialog).findByRole('radio', { name: /Carla Diaz/ }))
    db.fallback = { ...db.fallback, closed: true } // closed by someone else after the page loaded
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }))
    expect(await screen.findByText('This week is closed and can no longer be changed.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('the empty state offers the same dialog', async () => {
    const { user } = setup({ empty: true })
    await user.click(await screen.findByRole('button', { name: 'Assign employees' }))
    expect(await screen.findByRole('dialog', { name: 'Assign employee' })).toBeInTheDocument()
  })
})

describe('edit contracted hours', () => {
  it('updates the hours with If-Match and refreshes the overview', async () => {
    const { user, log, db } = setup()
    await user.click(await screen.findByRole('button', { name: 'Edit hours of Ana Lopez' }))
    const dialog = await screen.findByRole('dialog', { name: /Contracted hours of Ana Lopez/ })
    const hours = within(dialog).getByRole('textbox', { name: /Contracted hours/ })
    expect(hours).toHaveValue('40.00')
    await user.clear(hours)
    await user.type(hours, '32.5')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(log).toEqual([expect.objectContaining({ method: 'PUT', path: `/api/v1/assignments/${ANA}`, ifMatch: '0', body: { contractedHours: 32.5 } })])
    expect(await within(await list()).findByText('32.50 h')).toBeInTheDocument()
    expect(db.overviewRequests.length).toBe(2)
    // The stats follow the new contract: 8.00 h planned against 32.50 h.
    expect(within(await list()).getAllByTestId('assignment-stats')[0]).toHaveTextContent('8.00 h / 32.50 h → −24.50 h')
  })

  it('on 412 toasts, refetches and keeps working with the new version', async () => {
    const { user, log, db } = setup()
    await user.click(await screen.findByRole('button', { name: 'Edit hours of Ana Lopez' }))
    db.bumpAssignmentVersion(ANA) // someone else edited it
    const dialog = await screen.findByRole('dialog', { name: /Contracted hours of Ana Lopez/ })
    const hours = within(dialog).getByRole('textbox', { name: /Contracted hours/ })
    await user.clear(hours)
    await user.type(hours, '30')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(STALE_VERSION_MESSAGE)).toBeInTheDocument()
    await waitFor(() => expect(db.overviewRequests.length).toBe(2))

    // Retry with the refreshed version.
    await user.click(await screen.findByRole('button', { name: 'Edit hours of Ana Lopez' }))
    const retry = await screen.findByRole('dialog', { name: /Contracted hours of Ana Lopez/ })
    const field = within(retry).getByRole('textbox', { name: /Contracted hours/ })
    await user.clear(field)
    await user.type(field, '30')
    await user.click(within(retry).getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(log.map((r) => r.ifMatch)).toEqual(['0', '1']))
    expect(await within(await list()).findByText('30.00 h')).toBeInTheDocument()
  })

  it('validates the hours before sending', async () => {
    const { user, log } = setup()
    await user.click(await screen.findByRole('button', { name: 'Edit hours of Ana Lopez' }))
    const dialog = await screen.findByRole('dialog', { name: /Contracted hours of Ana Lopez/ })
    await user.clear(within(dialog).getByRole('textbox', { name: /Contracted hours/ }))
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(within(dialog).getByText('Contracted hours are required.')).toBeInTheDocument()
    expect(log).toHaveLength(0)
  })
})

describe('remove an assignment', () => {
  it('warns that its shifts will be deleted and, once confirmed, removes the row and its shifts', async () => {
    const { user, log } = setup()
    await user.click(await screen.findByRole('button', { name: 'Remove Ana Lopez' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Remove from this week?' })
    expect(confirm).toHaveTextContent('Its 2 shifts will be deleted.')
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Remove Ana Lopez' })).not.toBeInTheDocument())
    expect(log).toEqual([expect.objectContaining({ method: 'DELETE', path: `/api/v1/assignments/${ANA}`, ifMatch: '0' })])
    // Her shifts are gone from the grid; the selection fell back to the remaining assignment.
    expect(within(screen.getByRole('group', { name: 'Monday' })).queryByText('Ana Lopez')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ben Ortiz' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('sends nothing when the confirmation is cancelled', async () => {
    const { user, log } = setup()
    await user.click(await screen.findByRole('button', { name: 'Remove Ben Ortiz' }))
    const confirm = await screen.findByRole('alertdialog')
    expect(confirm).toHaveTextContent('Its 1 shift will be deleted.')
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(log).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Ben Ortiz' })).toBeInTheDocument()
  })

  it('on 412 toasts and refetches', async () => {
    const { user, db } = setup()
    await user.click(await screen.findByRole('button', { name: 'Remove Ben Ortiz' }))
    db.bumpAssignmentVersion(BEN)
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText(STALE_VERSION_MESSAGE)).toBeInTheDocument()
    await waitFor(() => expect(db.overviewRequests.length).toBe(2))
    expect(screen.getByRole('button', { name: 'Ben Ortiz' })).toBeInTheDocument()
  })
})

describe('closed week', () => {
  it('disables every assignment action', async () => {
    const { user } = setup({ closed: true })
    expect(await screen.findByRole('button', { name: 'Assign employee' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Edit hours of Ana Lopez' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove Ana Lopez' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Remove Ana Lopez' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('disables the empty-state call to action', async () => {
    setup({ closed: true, empty: true })
    expect(await screen.findByRole('button', { name: 'Assign employees' })).toBeDisabled()
  })
})
