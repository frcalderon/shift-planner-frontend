import { expect, test } from '@playwright/test'
import { currentIsoWeek, formatWeekLabel } from '../src/domain/isoWeek'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('admin') })

test.describe('week planner', () => {
  let api: TestApi
  let storeId: string
  let employeeName: string
  const week = currentIsoWeek()

  test.beforeAll(async () => {
    api = await TestApi.create('admin')
    storeId = (await api.createStore()).id
    await api.setDefaultHours(storeId, '09:00', '21:00')
    const employee = await api.createEmployee()
    employeeName = employee.name
    const assignment = await api.createAssignment(storeId, employee.id, week.year, week.week)
    await api.createShift(assignment.id, 1, '10:00', '14:00')
  })

  test.afterAll(async () => {
    await api.cleanup()
  })

  test('shows the shifts of the current week and navigates between weeks', async ({ page }) => {
    await page.goto(`/stores/${storeId}/weeks/${week.year}/${week.week}`)
    await expect(page.getByRole('heading', { level: 1, name: formatWeekLabel(week) })).toBeVisible()

    const monday = page.getByRole('group', { name: 'Monday', exact: true })
    await expect(monday.getByText(employeeName)).toBeVisible()
    await expect(monday.getByText(/10:00 – 14:00/)).toBeVisible()

    // The next week has the same default hours but no assignments yet.
    await page.getByRole('button', { name: 'Next week' }).click()
    await expect(page.getByText('No employees assigned to this week')).toBeVisible()
    await page.goBack()
    await expect(monday.getByText(employeeName)).toBeVisible()
  })

  test('redirects an invalid week to the current one', async ({ page }) => {
    await page.goto(`/stores/${storeId}/weeks/2026/54`)
    await expect(page.getByRole('heading', { level: 1, name: formatWeekLabel(currentIsoWeek()) })).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/weeks/${week.year}/${week.week}$`))
  })
})
