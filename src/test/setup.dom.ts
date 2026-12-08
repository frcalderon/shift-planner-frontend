import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { setupMswLifecycle } from './msw'

setupMswLifecycle()

afterEach(() => {
  cleanup()
  localStorage.clear()
})
