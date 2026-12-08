import { expect, test } from '@playwright/test'
import { currentIsoWeek } from '../src/domain/isoWeek'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

test.describe('week opening-hours override', () => {
  let api: TestApi
  let storeId: string
  const week = currentIsoWeek()

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    storeId = (await api.createStore()).id
    await api.setDefaultHours(storeId, '09:00', '21:00')
    // The grid only shows once someone is assigned to the week.
    const employee = await api.createEmployee()
    await api.createAssignment(storeId, employee.id, week.year, week.week)
  })

  test.afterAll(async () => {
    await api.cleanup()
  })

  test('customizes the week by closing Wednesday, then reverts to the default hours', async ({ page }) => {
    await page.goto(`/stores/${storeId}/weeks/${week.year}/${week.week}`)
    await expect(page.getByText('Default hours', { exact: true })).toBeVisible()
    const wednesday = page.getByRole('group', { name: 'Wednesday', exact: true })
    await expect(wednesday).not.toHaveAttribute('aria-disabled', 'true')

    await page.getByRole('button', { name: "Customize this week's hours" }).click()
    const dialog = page.getByRole('dialog', { name: "Customize this week's hours" })
    await dialog.getByRole('group', { name: 'Wednesday', exact: true }).getByRole('checkbox', { name: 'Closed' }).check()
    await dialog.getByRole('button', { name: 'Save hours' }).click()

    await expect(dialog).toBeHidden()
    await expect(page.getByText('Custom hours (this week)')).toBeVisible()
    await expect(wednesday).toHaveAttribute('aria-disabled', 'true')

    // The override persists.
    await page.reload()
    await expect(page.getByText('Custom hours (this week)')).toBeVisible()
    await expect(page.getByRole('group', { name: 'Wednesday', exact: true })).toHaveAttribute('aria-disabled', 'true')

    await page.getByRole('button', { name: 'Revert to default hours' }).click()
    await page.getByRole('alertdialog', { name: 'Revert to default hours?' }).getByRole('button', { name: 'Revert' }).click()

    await expect(page.getByText('Default hours', { exact: true })).toBeVisible()
    await expect(page.getByRole('group', { name: 'Wednesday', exact: true })).not.toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByRole('button', { name: 'Revert to default hours' })).toHaveCount(0)
  })
})
