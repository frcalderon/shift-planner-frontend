import { expect, test, type Locator, type Page } from '@playwright/test'
import { currentIsoWeek, formatWeekLabel } from '../src/domain/isoWeek'
import { TestApi } from './support/api'
import { storageStatePath } from './support/env'

/**
 * Paints a range on a day column with the mouse and returns the status of the POST /shifts it triggers. The mouse
 * works at viewport coordinates: the grid tells where its axis starts and how tall a cell is, and the column is scrolled
 * (the page, or the grid itself on small screens) so the range is in view before moving the mouse.
 */
async function paintShift(page: Page, column: Locator, from: string, to: string): Promise<number> {
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  const axisStart = Number(await column.getAttribute('data-axis-start'))
  const cellHeight = Number(await column.getAttribute('data-cell-height'))
  const step = Number(await column.getAttribute('data-step'))
  const offset = (time: string) => ((minutes(time) - axisStart) / step) * cellHeight + cellHeight / 2

  await column.scrollIntoViewIfNeeded()
  // Centre the middle of the range in the viewport (the grid scroller first, then the page).
  await column.evaluate(
    (element, middle) => {
      const target = () => element.getBoundingClientRect().top + middle - window.innerHeight / 2
      element.closest('[data-grid-scroller]')?.scrollBy(0, target())
      window.scrollBy(0, target())
    },
    (offset(from) + offset(to)) / 2,
  )
  const box = (await column.boundingBox())!
  const x = box.x + box.width / 2
  const created = page.waitForResponse((r) => r.url().endsWith('/shifts') && r.request().method() === 'POST')
  await page.mouse.move(x, box.y + offset(from))
  await page.mouse.down()
  await page.mouse.move(x, box.y + offset(to), { steps: 8 })
  await page.mouse.up()
  return (await created).status()
}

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
    await page.goto(`/stores/${ownStore}/weeks/${week.year}/${week.week}`)

    const tuesday = page.getByRole('group', { name: 'Tuesday', exact: true })
    await expect(tuesday).toBeVisible()

    const paint = async (from: string, to: string) => expect(await paintShift(page, tuesday, from, to)).toBe(201)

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

  test('names the store of a conflicting shift in another store', async ({ page }) => {
    // The employee works in two stores: she has Tuesday 10:00–14:00 in store A, then an overlapping range is painted in store B.
    const storeA = await api.createStore()
    await api.setDefaultHours(storeA.id, '09:00', '21:00')
    const other = (await api.createStore()).id
    await api.setDefaultHours(other, '09:00', '21:00')
    const employee = await api.createEmployee()
    const first = await api.createAssignment(storeA.id, employee.id, week.year, week.week)
    await api.createShift(first.id, 2, '10:00', '14:00')
    await api.createAssignment(other, employee.id, week.year, week.week)

    await page.goto(`/stores/${other}/weeks/${week.year}/${week.week}`)
    const tuesday = page.getByRole('group', { name: 'Tuesday', exact: true })
    await expect(tuesday).toBeVisible()
    expect(await paintShift(page, tuesday, '12:00', '14:45')).toBe(409)

    await expect(page.getByText(`${employee.name} already has a shift on Tuesday 10:00–14:00 in ${storeA.name}.`)).toBeVisible()
    await expect(tuesday.locator('[data-shift-id]')).toHaveCount(0) // the painted block snapped back
  })

  test('is usable on a narrow screen: mobile menu, scrollable grid and keyboard editing', async ({ page }) => {
    const ownStore = (await api.createStore()).id
    await api.setDefaultHours(ownStore, '09:00', '21:00')
    const employee = await api.createEmployee()
    await api.createAssignment(ownStore, employee.id, week.year, week.week)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/stores/${ownStore}/weeks/${week.year}/${week.week}`)

    // The shell collapses into a menu and the page itself does not scroll sideways.
    const menu = page.getByRole('button', { name: 'Menu' })
    await expect(menu).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden()
    await menu.click()
    await expect(page.getByRole('link', { name: 'Employees' })).toBeVisible()
    await page.getByRole('button', { name: 'Close menu' }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    // The grid scrolls inside its own container.
    const scroller = page.locator('[data-grid-scroller]')
    await expect(scroller).toBeVisible()
    expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)

    // Keyboard only: Enter creates a one-hour shift, an arrow moves it, Delete asks and removes it.
    const tuesday = page.getByRole('group', { name: 'Tuesday', exact: true })
    await tuesday.scrollIntoViewIfNeeded()
    await tuesday.focus()
    const created = page.waitForResponse((r) => r.url().endsWith('/shifts') && r.request().method() === 'POST')
    await page.keyboard.press('Enter')
    expect((await created).status()).toBe(201)
    const shift = tuesday.getByRole('group', { name: new RegExp(`^${employee.name} · Tue 09:00–10:00 · 1.00 h$`) })
    await expect(shift).toBeVisible()

    await shift.focus() // waits until the POST settled (the name has no "saving" suffix)
    const moved = page.waitForResponse((r) => r.url().includes('/shifts/') && r.request().method() === 'PUT')
    await page.keyboard.press('ArrowDown')
    expect((await moved).status()).toBe(200)
    await expect(tuesday.getByText(/09:15 – 10:15/)).toBeVisible()

    await tuesday.getByRole('group', { name: /09:15–10:15 · 1.00 h$/ }).focus() // not the "saving" name: a shift being saved ignores keys
    await page.keyboard.press('Delete')
    const dialog = page.getByRole('alertdialog', { name: 'Delete shift' })
    const deleted = page.waitForResponse((r) => r.url().includes('/shifts/') && r.request().method() === 'DELETE')
    await dialog.getByRole('button', { name: 'Delete' }).click()
    expect((await deleted).status()).toBe(204)
    await expect(tuesday.getByText(/09:15 – 10:15/)).toHaveCount(0)
  })

  test('redirects an invalid week to the current one', async ({ page }) => {
    await page.goto(`/stores/${storeId}/weeks/2026/54`)
    await expect(page.getByRole('heading', { level: 1, name: formatWeekLabel(currentIsoWeek()) })).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`/weeks/${week.year}/${week.week}$`))
  })
})
