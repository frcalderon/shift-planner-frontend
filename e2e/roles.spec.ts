import { expect, test } from '@playwright/test'
import { TestApi, type StoreData } from './support/api'
import { storageStatePath } from './support/env'

test.use({ storageState: storageStatePath('manager') })

test.describe('manager sees no ADMIN-only actions', () => {
  let api: TestApi
  let store: StoreData
  let unassigned: StoreData

  test.beforeAll(async () => {
    // Data is created as admin; only `store` is assigned to the manager.
    api = await TestApi.create('admin')
    store = await api.createStore()
    unassigned = await api.createStore()
    await api.assignStoreToManager(store.id)
  })

  test.afterAll(async () => {
    await api.cleanup()
  })

  test('the stores list and detail have no write actions and the Managers entry is hidden', async ({ page }) => {
    await page.goto('/stores')
    await expect(page.getByRole('link', { name: store.name })).toBeVisible()
    // The manager only sees the assigned store.
    await expect(page.getByRole('link', { name: unassigned.name })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'New store' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Managers' })).toHaveCount(0)

    await page.getByRole('link', { name: store.name }).click()
    await expect(page.getByRole('heading', { level: 1, name: store.name })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  })

  test('the employees screens have no write actions', async ({ page }) => {
    const employee = await api.createEmployee()
    await page.goto('/employees')
    await expect(page.getByRole('link', { name: employee.name })).toBeVisible()
    await expect(page.getByRole('button', { name: 'New employee' })).toHaveCount(0)

    await page.getByRole('link', { name: employee.name }).click()
    await expect(page.getByRole('heading', { level: 1, name: employee.name })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Balance history' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Adjust balance' })).toHaveCount(0)
  })

  test('/managers and an unassigned store show the access pages', async ({ page }) => {
    await page.goto('/managers')
    await expect(page.getByRole('heading', { name: "You don't have access to this page" })).toBeVisible()

    await page.goto(`/stores/${unassigned.id}`)
    await expect(page.getByRole('heading', { name: "You don't have access to this store" })).toBeVisible()
  })
})
