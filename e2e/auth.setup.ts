import { test as setup } from '@playwright/test'
import { storageStatePath, type E2eRole } from './support/env'
import { login } from './support/login'

// Logs in once per role and stores the browser state, so specs that only need a session can reuse it
// with `test.use({ storageState: storageStatePath('manager') })`.
for (const role of ['manager', 'admin'] as const satisfies E2eRole[]) {
  setup(`authenticate as ${role}`, async ({ page }) => {
    await login(page, role)
    await page.context().storageState({ path: storageStatePath(role) })
  })
}
