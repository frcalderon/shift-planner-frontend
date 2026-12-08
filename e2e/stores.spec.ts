import { expect, test } from '@playwright/test'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

test.describe('stores management', () => {
  let api: TestApi
  let name: string
  let renamed: string

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    name = api.uniqueName('store')
    renamed = `${name}-renamed`
  })

  test.afterAll(async () => {
    // The store is created through the UI: remove it here if the test failed before deleting it.
    await api.removeStoresNamed(name, renamed)
    await api.cleanup()
  })

  test('creates, edits and deletes a store through the UI', async ({ page }) => {
    await page.goto('/stores')
    await page.getByRole('button', { name: 'New store' }).click()
    const createDialog = page.getByRole('dialog', { name: 'New store' })
    await createDialog.getByRole('textbox', { name: /Name/ }).fill(name)
    await createDialog.getByRole('textbox', { name: 'Address' }).fill('1 Test Street')
    await createDialog.getByRole('button', { name: 'Create store' }).click()

    // Lands on the detail page of the new store.
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await expect(page.getByText('1 Test Street')).toBeVisible()

    await page.getByRole('button', { name: 'Edit' }).click()
    const editDialog = page.getByRole('dialog', { name: 'Edit store' })
    await editDialog.getByRole('textbox', { name: /Name/ }).fill(renamed)
    await editDialog.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('heading', { level: 1, name: renamed })).toBeVisible()

    await page.getByRole('button', { name: 'Delete' }).click()
    await page.getByRole('alertdialog', { name: 'Delete store?' }).getByRole('button', { name: 'Delete' }).click()
    await expect(page).toHaveURL(/\/stores$/)
    await expect(page.getByRole('link', { name: renamed })).toHaveCount(0)
  })
})
