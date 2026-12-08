import { expect, type Page } from '@playwright/test'
import { credentialsFor, type E2eRole } from './env'

/** Opens the app and signs in through the Keycloak login form; resolves once the app shell shows the user. */
export async function login(page: Page, role: E2eRole) {
  const { username, password } = credentialsFor(role)
  await page.goto('/')
  await page.locator('#username').fill(username)
  await page.locator('#password').fill(password)
  await page.locator('#kc-login').click()
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await expect(page.getByTestId('user-menu-slot')).toContainText(username)
}
