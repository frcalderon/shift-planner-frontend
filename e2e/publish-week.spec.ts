import { expect, test, type Page } from '@playwright/test'
import { currentIsoWeek, nextIsoWeek } from '../src/domain/isoWeek'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

// Toasts stack; waiting for each one to go away keeps the next assertion on a single, newest toast.
async function expectToastThenGone(page: Page, message: string) {
  const toast = page.getByText(message)
  await expect(toast).toBeVisible()
  await expect(toast).toHaveCount(0, { timeout: 15_000 })
}

test.describe('publish week', () => {
  let api: TestApi
  let storeId: string
  let employeeName: string
  let assignmentId: string
  // A future week: two weeks from now (publishing is refused for weeks that have ended).
  const week = [1, 2].reduce((w) => nextIsoWeek(w) ?? w, currentIsoWeek())

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    storeId = (await api.createStore()).id
    await api.setDefaultHours(storeId, '09:00', '21:00')
    const employee = await api.createEmployee(undefined, 40)
    employeeName = employee.name
    assignmentId = (await api.createAssignment(storeId, employee.id, week.year, week.week)).id
    await api.createShift(assignmentId, 1, '09:00', '13:00')
  })

  test.afterAll(async () => {
    await api.cleanup()
  })

  // Emails are sent asynchronously and best effort by the backend: only the UI contract is asserted here.
  test('publishes, shows pending changes, republishes only the change and then reports no changes', async ({ page }) => {
    await page.goto(`/stores/${storeId}/weeks/${week.year}/${week.week}`)
    await expect(page.getByText('Not published')).toBeVisible()

    // First publication: every assignee is listed.
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    let dialog = page.getByRole('alertdialog', { name: 'Publish this week?' })
    await expect(dialog.getByRole('list', { name: 'Recipients' })).toContainText(employeeName)
    await dialog.getByRole('button', { name: 'Publish', exact: true }).click()
    await expect(dialog).toBeHidden()
    await expectToastThenGone(page, 'Week published. 1 employee notified by email.')
    await expect(page.getByText(/^Published by .+ on /)).toBeVisible()
    await expect(page.getByText(/changes pending/)).toHaveCount(0)

    // Another session changes a shift: the badge and the row show it after a reload.
    await api.createShift(assignmentId, 2, '10:00', '14:00')
    await page.reload()
    await expect(page.getByText(/^Published by .+ · changes pending$/)).toBeVisible()
    const rows = page.getByRole('region', { name: 'Assigned employees' })
    await expect(rows.getByText('Changed')).toBeVisible()

    await page.getByRole('button', { name: 'Publish changes' }).click()
    dialog = page.getByRole('alertdialog', { name: 'Publish changes?' })
    await expect(dialog.getByRole('list', { name: 'Recipients' })).toContainText(`${employeeName}(Changed)`)
    await dialog.getByRole('button', { name: 'Publish changes' }).click()
    await expect(dialog).toBeHidden()
    await expectToastThenGone(page, 'Week published. 1 employee notified by email.')
    await expect(page.getByText(/changes pending/)).toHaveCount(0)
    await expect(rows.getByText('Changed')).toHaveCount(0)

    // Nothing changed since: publishing again sends no emails.
    await page.getByRole('button', { name: 'Publish changes' }).click()
    await page.getByRole('alertdialog', { name: 'Publish changes?' }).getByRole('button', { name: 'Publish changes' }).click()
    await expect(page.getByText('No changes, no emails sent')).toBeVisible()
  })
})
