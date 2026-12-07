/**
 * Typed, validated access to the Vite environment (`import.meta.env`). See `.env.example`.
 *
 * Every variable is optional: a missing or empty value falls back to the documented default, so
 * `npm run dev` works without any `.env` file. A value that is set but invalid throws while this
 * module is evaluated, so the app fails at startup with a message naming the variable, instead of
 * failing later with an obscure network error.
 */

export type AppConfig = {
  apiBaseUrl: string
  keycloakUrl: string
  keycloakRealm: string
  keycloakClientId: string
}

export const configDefaults: AppConfig = {
  apiBaseUrl: 'http://localhost:8080/api/v1',
  keycloakUrl: 'http://localhost:8180',
  keycloakRealm: 'shift-planner',
  keycloakClientId: 'shift-planner-web',
}

type EnvSource = Partial<ImportMetaEnv>
type EnvKey = 'VITE_API_BASE_URL' | 'VITE_KEYCLOAK_URL' | 'VITE_KEYCLOAK_REALM' | 'VITE_KEYCLOAK_CLIENT_ID'

function readValue(env: EnvSource, key: EnvKey, fallback: string): string {
  const value = env[key]?.trim()
  return value ? value : fallback
}

function readUrl(env: EnvSource, key: EnvKey, fallback: string): string {
  const value = readValue(env, key, fallback)

  let parsed: URL | undefined
  try {
    parsed = new URL(value)
  } catch {
    parsed = undefined
  }
  if (!parsed || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
    throw new Error(`Invalid ${key}: "${value}" is not an absolute http(s) URL (for example "${fallback}").`)
  }

  return value.replace(/\/+$/, '')
}

export function parseConfig(env: EnvSource): AppConfig {
  return {
    apiBaseUrl: readUrl(env, 'VITE_API_BASE_URL', configDefaults.apiBaseUrl),
    keycloakUrl: readUrl(env, 'VITE_KEYCLOAK_URL', configDefaults.keycloakUrl),
    keycloakRealm: readValue(env, 'VITE_KEYCLOAK_REALM', configDefaults.keycloakRealm),
    keycloakClientId: readValue(env, 'VITE_KEYCLOAK_CLIENT_ID', configDefaults.keycloakClientId),
  }
}

export const config: AppConfig = parseConfig(import.meta.env)
