import { expect, test } from '@playwright/test'
import { currentIsoWeek, prevIsoWeek } from '../src/domain/isoWeek'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

test.describe('close week', () => {
  let api: TestApi
  let storeId: string
  let employeeId: string
  let employeeName: string
  // A week that has certainly ended: four weeks ago.
  const week = [1, 2, 3, 4].reduce((w) => prevIsoWeek(w) ?? w, currentIsoWeek())

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    storeId = (await api.createStore()).id
    await api.setDefaultHours(storeId, '09:00', '21:00')
    const employee = await api.createEmployee(undefined, 40)
    employeeId = employee.id
    employeeName = employee.name
    const assignment = await api.createAssignment(storeId, employeeId, week.year, week.week)
    // 4 planned hours against 40 contracted: a difference of -36 h.
    await api.createShift(assignment.id, 1, '09:00', '13:00')
  })

  test.afterAll(async () => {
    // A closed week refuses the deletion of its assignments and shifts (409 WEEK_CLOSED), and the closure's balance
    // movement is immutable and blocks deleting the employee (409 EMPLOYEE_HAS_BALANCE_MOVEMENTS), which in turn
    // keeps the store (it has assignments). The test data stays behind, under unique `e2e-<timestamp>` names.
    await api.cleanup().catch((error: unknown) => {
      const text = String(error)
      const expected = ['WEEK_CLOSED', 'EMPLOYEE_HAS_BALANCE_MOVEMENTS', 'EMPLOYEE_HAS_ASSIGNMENTS', 'STORE_HAS_ASSIGNMENTS']
      if (!expected.some((code) => text.includes(code))) throw error
    })
  })

  test('closes a past week, locks it and writes the balance movement', async ({ page }) => {
    await page.goto(`/stores/${storeId}/weeks/${week.year}/${week.week}`)
    await expect(page.getByRole('button', { name: `Delete shift for ${employeeName}` })).toBeVisible()

    await page.getByRole('button', { name: 'Close week' }).click()
    const dialog = page.getByRole('alertdialog', { name: 'Close this week?' })
    const row = dialog.getByRole('row', { name: new RegExp(employeeName) })
    await expect(row).toContainText('4.00 h')
    await expect(row).toContainText('−36.00 h')
    await expect(row).toContainText('Will be subtracted from the balance')
    await dialog.getByRole('button', { name: 'Close week' }).click()

    await expect(dialog).toBeHidden()
    await expect(page.getByText(/^Closed by .+ on /)).toBeVisible()
    await expect(page.getByText('Week closed. 1 balance movement created.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Close week' })).toHaveCount(0)

    // Read-only: no shift can be deleted and the opening hours cannot be customized.
    await expect(page.getByRole('button', { name: /Delete shift/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: "Customize this week's hours" })).toBeDisabled()

    // It stays closed after a reload.
    await page.reload()
    await expect(page.getByText(/^Closed by .+ on /)).toBeVisible()
    await expect(page.getByRole('button', { name: /Delete shift/ })).toHaveCount(0)

    // The employee's balance shows the WEEK_CLOSURE movement.
    await page.goto(`/employees/${employeeId}`)
    await expect(page.locator('dd').filter({ hasText: '−36.00 h' })).toBeVisible()
    const movement = page.getByRole('row', { name: /Week closure/ })
    await expect(movement).toContainText('−36.00 h')
    await expect(movement.getByRole('link', { name: `Week ${week.week}, ${week.year}` })).toBeVisible()
  })
})
