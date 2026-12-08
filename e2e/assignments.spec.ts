import { expect, test } from '@playwright/test'
import { currentIsoWeek } from '../src/domain/isoWeek'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

test.describe('weekly assignments', () => {
  let api: TestApi
  let storeId: string
  let employeeName: string
  const week = currentIsoWeek()

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    storeId = (await api.createStore()).id
    await api.setDefaultHours(storeId, '09:00', '21:00')
    employeeName = (await api.createEmployee(undefined, 30)).name
  })

  test.afterAll(async () => {
    await api.cleanup()
  })

  test('assigns an employee, edits the contracted hours and removes the assignment', async ({ page }) => {
    await page.goto(`/stores/${storeId}/weeks/${week.year}/${week.week}`)
    await page.getByRole('button', { name: 'Assign employees' }).click()

    // Assign: the picker offers the employee, with her default hours prefilled.
    const assign = page.getByRole('dialog', { name: 'Assign employee' })
    await assign.getByRole('searchbox', { name: 'Search employees' }).fill(employeeName)
    await assign.getByRole('radio', { name: new RegExp(employeeName) }).check()
    await expect(assign.getByRole('textbox', { name: /Contracted hours/ })).toHaveValue('30.00')
    await assign.getByRole('button', { name: 'Assign', exact: true }).click()

    const employees = page.getByRole('region', { name: 'Assigned employees' })
    await expect(employees.getByRole('button', { name: employeeName, exact: true })).toBeVisible()
    await expect(employees.getByText('30.00 h', { exact: true })).toBeVisible()

    // Edit the contracted hours.
    await employees.getByRole('button', { name: `Edit hours of ${employeeName}` }).click()
    const edit = page.getByRole('dialog', { name: /Contracted hours of/ })
    await edit.getByRole('textbox', { name: /Contracted hours/ }).fill('24.5')
    await edit.getByRole('button', { name: 'Save changes' }).click()
    await expect(employees.getByText('24.50 h', { exact: true })).toBeVisible()

    // Remove it, after the confirmation.
    await employees.getByRole('button', { name: `Remove ${employeeName}` }).click()
    const confirm = page.getByRole('alertdialog', { name: 'Remove from this week?' })
    await expect(confirm).toContainText('It has no shifts.')
    await confirm.getByRole('button', { name: 'Remove' }).click()
    await expect(page.getByText('No employees assigned to this week')).toBeVisible()
  })
})
