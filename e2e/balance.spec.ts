import { expect, test } from '@playwright/test'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

test.describe('employee balance', () => {
  let api: TestApi
  let name: string
  let employeeId: string

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    const employee = await api.createEmployee()
    name = employee.name
    employeeId = employee.id
  })

  test.afterAll(async () => {
    // Movements are immutable and the API refuses to delete an employee that has any (409
    // EMPLOYEE_HAS_BALANCE_MOVEMENTS), so this employee stays behind (unique `e2e-<timestamp>` name).
    await api.cleanup().catch((error: unknown) => {
      if (!String(error).includes('EMPLOYEE_HAS_BALANCE_MOVEMENTS')) throw error
    })
  })

  test('adds a manual adjustment and shows the new balance and movement', async ({ page }) => {
    await page.goto(`/employees/${employeeId}`)
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await expect(page.getByText('No movements')).toBeVisible()

    await page.getByRole('button', { name: 'Adjust balance' }).click()
    const dialog = page.getByRole('dialog', { name: 'Adjust balance' })
    await dialog.getByRole('textbox', { name: /Hours/ }).fill('2.50')
    await dialog.getByRole('textbox', { name: /Reason/ }).fill('e2e adjustment')
    await dialog.getByRole('button', { name: 'Apply adjustment' }).click()

    await expect(dialog).toBeHidden()
    await expect(page.locator('dd').filter({ hasText: '+2.50 h' })).toBeVisible()
    const row = page.getByRole('row', { name: /e2e adjustment/ })
    await expect(row).toContainText('Manual adjustment')
    await expect(row).toContainText('+2.50 h')
  })
})
