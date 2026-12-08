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

  test('plans a split shift that survives a reload, and deletes a shift after confirming', async ({ page }) => {
    // A store of its own, with one employee and no shifts: the grid paints for that employee.
    const ownStore = (await api.createStore()).id
    await api.setDefaultHours(ownStore, '09:00', '21:00')
    const employee = await api.createEmployee()
    await api.createAssignment(ownStore, employee.id, week.year, week.week)
    // Tall enough to show the grid until 21:00 without scrolling (the mouse paints at page coordinates).
    await page.setViewportSize({ width: 1280, height: 1400 })
    await page.goto(`/stores/${ownStore}/weeks/${week.year}/${week.week}`)

    const tuesday = page.getByRole('group', { name: 'Tuesday', exact: true })
    await expect(tuesday).toBeVisible()

    // The axis starts at 09:00 and each 15-minute cell is 20 px high.
    const paint = async (from: string, to: string) => {
      const box = (await tuesday.boundingBox())!
      const y = (time: string) => {
        const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
        return box.y + ((minutes - 540) / 15) * 20 + 10
      }
      const x = box.x + box.width / 2
      const created = page.waitForResponse((r) => r.url().endsWith('/shifts') && r.request().method() === 'POST')
      await page.mouse.move(x, y(from))
      await page.mouse.down()
      await page.mouse.move(x, y(to), { steps: 8 })
      await page.mouse.up()
      expect((await created).status()).toBe(201)
    }

    await paint('09:00', '11:45') // 09:00–12:00
    await paint('15:00', '17:45') // 15:00–18:00
    await expect(tuesday.getByText(/09:00 – 12:00/)).toBeVisible()
    await expect(tuesday.getByText(/15:00 – 18:00/)).toBeVisible()

    await page.reload()
    await expect(tuesday.getByText(/09:00 – 12:00/)).toBeVisible()
    await expect(tuesday.getByText(/15:00 – 18:00/)).toBeVisible()

    const afternoon = tuesday.locator('[data-shift-id]').filter({ hasText: '15:00 – 18:00' })
    await afternoon.getByRole('button', { name: /Delete shift/ }).click()
    const dialog = page.getByRole('alertdialog', { name: 'Delete shift' })
    await expect(dialog).toContainText(`Delete ${employee.name}'s shift on Tuesday 15:00–18:00?`)
    const deleted = page.waitForResponse((r) => r.url().includes('/shifts/') && r.request().method() === 'DELETE')
    await dialog.getByRole('button', { name: 'Delete' }).click()
    expect((await deleted).status()).toBe(204)
    await expect(tuesday.getByText(/15:00 – 18:00/)).toHaveCount(0)

    await page.reload()
    await expect(tuesday.getByText(/09:00 – 12:00/)).toBeVisible()
    await expect(tuesday.getByText(/15:00 – 18:00/)).toHaveCount(0)
  })

  test('redirects an invalid week to the current one', async ({ page }) => {
    await page.goto(`/stores/${storeId}/weeks/2026/54`)
    await expect(page.getByRole('heading', { level: 1, name: formatWeekLabel(currentIsoWeek()) })).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/weeks/${week.year}/${week.week}$`))
  })
})
