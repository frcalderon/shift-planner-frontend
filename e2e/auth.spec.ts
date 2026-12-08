import { expect, test } from '@playwright/test'
import { credentialsFor, storageStatePath } from './support/env'
import { login } from './support/login'

test.describe('login and logout', () => {
  test('login through Keycloak lands on the app shell showing the username', async ({ page }) => {
    await login(page, 'manager')
    await expect(page.getByTestId('user-menu-slot')).toContainText(credentialsFor('manager').username)
    await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible()
  })

  test('logout returns to the Keycloak login page', async ({ page }) => {
    await login(page, 'manager')
    await page.getByRole('button', { name: 'Logout' }).click()
    await expect(page.locator('#username')).toBeVisible()
    await expect(page.locator('#kc-login')).toBeVisible()
  })
})

test.describe('stored session', () => {
  test.use({ storageState: storageStatePath('admin') })

  test('reuses the saved login state without showing the login form', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('user-menu-slot')).toContainText(credentialsFor('admin').username)
  })
})
