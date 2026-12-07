import { screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { useEffect, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { config } from '../config'
import { renderWithProviders } from './render'
import { server } from './server'

// Test-only component: proves the MSW wiring until a real screen calls the API.
function StoreNames() {
  const [names, setNames] = useState<string[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/stores`)
      .then((response) => (response.ok ? (response.json() as Promise<{ name: string }[]>) : Promise.reject(new Error())))
      .then((stores) => setNames(stores.map((store) => store.name)))
      .catch(() => setFailed(true))
  }, [])

  if (failed) return <p role="alert">Could not load stores</p>
  if (!names) return <p>Loading…</p>
  return (
    <ul>
      {names.map((name) => (
        <li key={name}>{name}</li>
      ))}
    </ul>
  )
}

describe('MSW test setup', () => {
  it('serves a mocked endpoint to a component', async () => {
    server.use(http.get(`${config.apiBaseUrl}/stores`, () => HttpResponse.json([{ name: 'Downtown' }, { name: 'Airport' }])))

    renderWithProviders(<StoreNames />)

    expect(await screen.findByText('Downtown')).toBeInTheDocument()
    expect(screen.getByText('Airport')).toBeInTheDocument()
  })

  it('supports error responses per test', async () => {
    server.use(http.get(`${config.apiBaseUrl}/stores`, () => HttpResponse.json({ status: 500 }, { status: 500 })))

    renderWithProviders(<StoreNames />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load stores')
  })
})
