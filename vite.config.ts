import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The dev and preview servers must run on 5173: it is the only origin allowed by the API's CORS
// configuration and by the Keycloak redirect URIs (see README.md).
const port = 5173

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port, strictPort: true },
  preview: { port, strictPort: true },
})
