import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// The dev and preview servers must run on 5173: it is the only origin allowed by the API's CORS
// configuration and by the Keycloak redirect URIs (see README.md).
const port = 5173

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
  test: {
    // Two projects: pure logic runs in node, component tests (*.test.tsx) run in jsdom.
    // Both share the setup file (MSW lifecycle); jest-dom matchers are only registered under jsdom.
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          setupFiles: ['src/test/setup.node.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          setupFiles: ['src/test/setup.dom.ts'],
        },
      },
    ],
  },
})
