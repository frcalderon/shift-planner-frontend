import { describe, expect, it } from 'vitest'
import { configDefaults, parseConfig } from './config'

describe('parseConfig', () => {
  it('falls back to the documented defaults when nothing is set', () => {
    expect(parseConfig({})).toEqual({
      apiBaseUrl: 'http://localhost:8080/api/v1',
      keycloakUrl: 'http://localhost:8180',
      keycloakRealm: 'shift-planner',
      keycloakClientId: 'shift-planner-web',
    })
    expect(parseConfig({})).toEqual(configDefaults)
  })

  it('treats empty and whitespace-only values as missing', () => {
    expect(parseConfig({ VITE_API_BASE_URL: '', VITE_KEYCLOAK_REALM: '   ' })).toEqual(configDefaults)
  })

  it('uses the values that are set and keeps the defaults for the rest', () => {
    const config = parseConfig({
      VITE_API_BASE_URL: 'https://api.example.com/api/v1',
      VITE_KEYCLOAK_CLIENT_ID: 'other-client',
    })

    expect(config.apiBaseUrl).toBe('https://api.example.com/api/v1')
    expect(config.keycloakClientId).toBe('other-client')
    expect(config.keycloakUrl).toBe(configDefaults.keycloakUrl)
    expect(config.keycloakRealm).toBe(configDefaults.keycloakRealm)
  })

  it('strips trailing slashes from URLs so paths can be appended safely', () => {
    expect(parseConfig({ VITE_API_BASE_URL: 'http://localhost:8080/api/v1/' }).apiBaseUrl).toBe(
      'http://localhost:8080/api/v1',
    )
  })

  it('throws a clear message naming the variable when a URL is not absolute', () => {
    expect(() => parseConfig({ VITE_API_BASE_URL: 'localhost:8080/api/v1' })).toThrow(
      'Invalid VITE_API_BASE_URL: "localhost:8080/api/v1" is not an absolute http(s) URL (for example "http://localhost:8080/api/v1").',
    )
    expect(() => parseConfig({ VITE_KEYCLOAK_URL: 'not a url' })).toThrow(
      /^Invalid VITE_KEYCLOAK_URL: "not a url" is not an absolute http\(s\) URL/,
    )
  })

  it('rejects URLs that do not use http or https', () => {
    expect(() => parseConfig({ VITE_KEYCLOAK_URL: 'ftp://localhost:8180' })).toThrow(
      /^Invalid VITE_KEYCLOAK_URL: "ftp:\/\/localhost:8180" is not an absolute http\(s\) URL/,
    )
  })
})
