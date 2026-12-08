import { expect, test } from '@playwright/test'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

test.describe('store default opening hours', () => {
  let api: TestApi
  let storeId: string

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    storeId = (await api.createStore()).id
  })

  test.afterAll(async () => {
    await api.cleanup()
  })

  test('sets the weekly hours and they persist after a reload', async ({ page }) => {
    await page.goto(`/stores/${storeId}/hours`)
    await expect(page.getByRole('heading', { level: 1, name: 'Default opening hours' })).toBeVisible()
    // A new store has no hours: closed all week.
    await expect(page.getByText(/closed all week/)).toBeVisible()

    const day = (name: string) => page.getByRole('group', { name, exact: true })
    for (const name of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
      await day(name).getByRole('checkbox', { name: 'Closed' }).uncheck()
      await day(name).getByLabel('Opens').fill('09:30')
      await day(name).getByLabel('Closes').fill('21:00')
    }
    await day('Saturday').getByRole('checkbox', { name: 'Closed' }).uncheck()
    await day('Saturday').getByLabel('Opens').fill('10:00')
    await day('Saturday').getByLabel('Closes').fill('20:00')

    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Opening hours saved.')).toBeVisible()

    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Default opening hours' })).toBeVisible()
    for (const name of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
      await expect(day(name).getByLabel('Opens')).toHaveValue('09:30')
      await expect(day(name).getByLabel('Closes')).toHaveValue('21:00')
    }
    await expect(day('Saturday').getByLabel('Opens')).toHaveValue('10:00')
    await expect(day('Saturday').getByLabel('Closes')).toHaveValue('20:00')
    await expect(day('Sunday').getByRole('checkbox', { name: 'Closed' })).toBeChecked()
    await expect(page.getByText(/closed all week/)).toHaveCount(0)
  })
})
