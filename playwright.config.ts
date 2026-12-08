import { existsSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

// Local credentials live in a git-ignored file (see .env.e2e.example); CI passes them as environment variables.
if (existsSync('.env.e2e.local')) process.loadEnvFile('.env.e2e.local')

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5173'

export default defineConfig({
  testDir: './e2e',
  // Tests share one backend database; unique data names keep them independent, but run serially to stay predictable.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      testIgnore: /auth\.setup\.ts/,
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
  // Starts the Vite dev server on 5173 (the only origin allowed by CORS and Keycloak) unless one is already running.
  webServer: {
    command: 'npm run dev',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
