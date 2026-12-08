export type E2eRole = 'manager' | 'admin'

export const keycloakUrl = process.env.E2E_KEYCLOAK_URL ?? 'http://localhost:8180'
export const keycloakRealm = process.env.E2E_KEYCLOAK_REALM ?? 'shift-planner'
export const apiUrl = process.env.E2E_API_URL ?? 'http://localhost:8080/api/v1'

export type Credentials = { username: string; password: string }

const variables: Record<E2eRole, { username: string; password: string }> = {
  manager: { username: 'E2E_USERNAME', password: 'E2E_PASSWORD' },
  admin: { username: 'E2E_ADMIN_USERNAME', password: 'E2E_ADMIN_PASSWORD' },
}

/** Reads the credentials of a dev user from the environment; fails with a clear message when missing. */
export function credentialsFor(role: E2eRole): Credentials {
  const names = variables[role]
  const username = process.env[names.username]
  const password = process.env[names.password]
  if (!username || !password) {
    throw new Error(
      `Missing ${names.username} / ${names.password}. Set them in the environment or in .env.e2e.local ` +
        '(see .env.e2e.example).',
    )
  }
  return { username, password }
}

/** Path where the logged-in browser state of a role is stored (git-ignored). */
export const storageStatePath = (role: E2eRole) => `e2e/.auth/${role}.json`
