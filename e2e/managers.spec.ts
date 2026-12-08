import { expect, test, type Page } from '@playwright/test'
import { TestApi, type StoreData } from './support/api'
import { credentialsFor, storageStatePath } from './support/env'

/** The list item whose username line is exactly `username` (not a substring of another manager's). */
const managerRow = (page: Page, username: string) =>
  page.getByRole('listitem').filter({ has: page.getByText(new RegExp(`^${username}( · .*)?$`)) })

test.use({ storageState: storageStatePath('admin') })

test.describe('manager store assignment', () => {
  let api: TestApi
  let store: StoreData

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    store = await api.createStore()
    // The test changes the `manager` user's stores through the UI: cleanup() restores the original ones.
    await api.rememberManagerAssignment()
  })

  test.afterAll(async () => {
    await api.cleanup()
  })

  test('an admin assigns a store to the manager', async ({ page }) => {
    const { username } = credentialsFor('manager')
    await page.goto('/managers')
    await expect(page.getByRole('heading', { level: 1, name: 'Managers' })).toBeVisible()
    const row = managerRow(page, username)
    await expect(row).toBeVisible()
    await expect(row).not.toContainText(store.name)

    await row.getByRole('button', { name: /Edit stores/ }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('Search stores').fill(store.name)
    await dialog.getByRole('checkbox', { name: store.name }).check()
    await dialog.getByRole('button', { name: 'Save' }).click()

    await expect(page.getByText(/Stores of .* updated\./)).toBeVisible()
    await expect(dialog).toHaveCount(0)
    await expect(row).toContainText(store.name)

    // The assignment is persisted: reload and look again.
    await page.reload()
    await expect(managerRow(page, username)).toContainText(store.name)
  })
})
