import { expect, test } from '@playwright/test'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

test.describe('employees management', () => {
  let api: TestApi
  let name: string
  let renamed: string
  let email: string

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    name = api.uniqueName('employee')
    renamed = `${name}-renamed`
    email = `e2e-${Date.now()}@example.test`
  })

  test.afterAll(async () => {
    // The employee is created through the UI: remove it here if the test failed before deleting it.
    await api.removeEmployeesWithEmail(email)
    await api.cleanup()
  })

  test('creates, edits and deletes an employee through the UI', async ({ page }) => {
    await page.goto('/employees')
    await page.getByRole('button', { name: 'New employee' }).click()
    const createDialog = page.getByRole('dialog', { name: 'New employee' })
    await createDialog.getByRole('textbox', { name: /Name/ }).fill(name)
    await createDialog.getByRole('textbox', { name: /Email/ }).fill(email)
    await createDialog.getByRole('textbox', { name: /Default contracted hours/ }).fill('37.5')
    await createDialog.getByRole('button', { name: 'Create employee' }).click()

    // Lands on the detail page of the new employee.
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await expect(page.getByText(email)).toBeVisible()
    await expect(page.getByText('37.50 h')).toBeVisible()
    await expect(page.getByText('0.00 h')).toBeVisible()

    await page.getByRole('button', { name: 'Edit' }).click()
    const editDialog = page.getByRole('dialog', { name: 'Edit employee' })
    await editDialog.getByRole('textbox', { name: /Name/ }).fill(renamed)
    await editDialog.getByRole('textbox', { name: /Default contracted hours/ }).fill('20')
    await editDialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('heading', { level: 1, name: renamed })).toBeVisible()
    await expect(page.getByText('20.00 h')).toBeVisible()

    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('alertdialog', { name: 'Delete employee?' }).getByRole('button', { name: 'Delete' }).click()
    await expect(page).toHaveURL(/\/employees$/)
    // Wait for the list (or its empty state) so the next assertion can't pass before the data loads.
    await expect(page.getByRole('table').or(page.getByText('No employees yet'))).toBeVisible()
    await expect(page.getByRole('link', { name: renamed })).toHaveCount(0)
  })
})
