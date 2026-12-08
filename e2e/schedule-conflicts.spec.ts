import { expect, test } from '@playwright/test'
import { currentIsoWeek, nextIsoWeek } from '../src/domain/isoWeek'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

test.describe('schedule changes that conflict with planned shifts', () => {
  let api: TestApi
  let storeId: string
  let employeeName: string
  const week = nextIsoWeek(currentIsoWeek())!

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    storeId = (await api.createStore()).id
    await api.setDefaultHours(storeId, '09:00', '21:00')
    const employee = await api.createEmployee()
    employeeName = employee.name
    const assignment = await api.createAssignment(storeId, employee.id, week.year, week.week)
    await api.createShift(assignment.id, 2, '10:00', '14:00')
  })

  test.afterAll(async () => {
    await api.cleanup()
  })

  test('closing a day that has a shift in the week override lists the shift and saves nothing', async ({ page }) => {
    await page.goto(`/stores/${storeId}/weeks/${week.year}/${week.week}`)
    await page.getByRole('button', { name: "Customize this week's hours" }).click()
    const editor = page.getByRole('dialog', { name: "Customize this week's hours" })
    await editor.getByRole('group', { name: 'Tuesday', exact: true }).getByRole('checkbox', { name: 'Closed' }).check()
    await editor.getByRole('button', { name: 'Save hours' }).click()

    const conflicts = page.getByRole('dialog', { name: 'Shifts outside the new opening hours' })
    await expect(conflicts.getByRole('listitem')).toHaveText([`${employeeName}, Tuesday 10:00–14:00`])

    // The editor stays open with the user's values and the week keeps its default hours.
    await conflicts.getByRole('button', { name: 'Understood' }).click()
    await expect(editor.getByRole('group', { name: 'Tuesday', exact: true }).getByRole('checkbox', { name: 'Closed' })).toBeChecked()
    await editor.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByText('Default hours', { exact: true })).toBeVisible()
  })
})
