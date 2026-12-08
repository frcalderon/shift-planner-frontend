import { useMutation, useQuery } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { api, ifMatch } from '../api/client'
import { queryKeys } from '../api/queryKeys'
import { useServerFieldErrors } from '../api/formErrors'
import { config } from '../config'
import { renderWithProviders } from '../test/render'
import { server } from '../test/server'
import { QueryProvider } from './QueryProvider'

// The shared `api` asks Keycloak for a token: answer with a fake one.
vi.mock('../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const url = (path: string) => `${config.apiBaseUrl}${path}`
const problem = (body: object, status: number) =>
  HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } })

// Test-only demo: a store form that loads a store and renames it with `If-Match`.
function StoreForm() {
  const { data: store } = useQuery({ queryKey: queryKeys.store('s1'), queryFn: () => api.get('/stores/{id}', { params: { path: { id: 's1' } } }) })
  const { errors, apply, clear } = useServerFieldErrors()
  const [name, setName] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: (value: string) =>
      api.put('/stores/{id}', { params: { path: { id: 's1' }, header: ifMatch(store!.version) }, body: { name: value } }),
    meta: { invalidates: [queryKeys.store('s1')] },
    onError: (error) => apply(error),
    onSuccess: () => clear(),
  })
  if (!store) return <p>Loading…</p>
  const value = name ?? store.name
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(value)
      }}
    >
      <label htmlFor="name">Name</label>
      <input
        id="name"
        value={value}
        aria-invalid={Boolean(errors.name)}
        aria-describedby={errors.name ? 'name-error' : undefined}
        onChange={(event) => {
          setName(event.target.value)
          clear('name')
        }}
      />
      {errors.name && <p id="name-error">{errors.name}</p>}
      <p data-testid="version">v{store.version}</p>
      <button type="submit">Save</button>
    </form>
  )
}

const renderForm = () => renderWithProviders(<StoreForm />, { wrappers: [QueryProvider] })

describe('server errors in forms', () => {
  it('shows backend field errors next to the right input', async () => {
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json({ id: 's1', name: 'Downtown', version: 1 })),
      http.put(url('/stores/s1'), () =>
        problem({ status: 400, errors: [{ field: 'name', code: 'Blank', message: 'must not be blank' }] }, 400),
      ),
    )
    const user = userEvent.setup()
    renderForm()
    const input = await screen.findByLabelText('Name')
    await user.clear(input)
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const message = await screen.findByText('This field cannot be blank.')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('This field cannot be blank.')
    expect(message).toHaveAttribute('id', 'name-error')

    await user.type(input, 'X') // editing a field clears its server error
    expect(screen.queryByText('This field cannot be blank.')).not.toBeInTheDocument()
  })

  it('on 412 informs the user and refetches the resource', async () => {
    let gets = 0
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json({ id: 's1', name: 'Downtown', version: ++gets })),
      http.put(url('/stores/s1'), () => problem({ status: 412, title: 'Precondition Failed' }, 412)),
    )
    const user = userEvent.setup()
    renderForm()
    expect(await screen.findByTestId('version')).toHaveTextContent('v1')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/changed this while you were editing/)
    await waitFor(() => expect(screen.getByTestId('version')).toHaveTextContent('v2'))
    expect(gets).toBe(2)
  })

  it('shows a business 409 as a toast with the extras interpolated', async () => {
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json({ id: 's1', name: 'Downtown', version: 1 })),
      http.put(url('/stores/s1'), () => problem({ status: 409, code: 'EMPLOYEE_EMAIL_TAKEN', email: 'a@b.com' }, 409)),
    )
    const user = userEvent.setup()
    renderForm()
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Another employee already uses the email a@b.com.')
  })

  it('reports a 428 as a bug in the console and a toast', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json({ id: 's1', name: 'Downtown', version: 1 })),
      http.put(url('/stores/s1'), () => problem({ status: 428 }, 428)),
    )
    const user = userEvent.setup()
    renderForm()
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/bug in the application/)
    expect(consoleError).toHaveBeenCalled()
  })

  it('shows the permission message on 403', async () => {
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json({ id: 's1', name: 'Downtown', version: 1 })),
      http.put(url('/stores/s1'), () => problem({ status: 403 }, 403)),
    )
    const user = userEvent.setup()
    renderForm()
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("You don't have permission to do this.")
  })

  it('toasts a failed query once per message', async () => {
    server.use(http.get(url('/stores/s1'), () => problem({ status: 403 }, 403)))
    renderForm()
    expect(await screen.findByRole('alert')).toHaveTextContent("You don't have permission to do this.")
  })

  it('does not toast when the mutation is silent', async () => {
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json({ id: 's1', name: 'Downtown', version: 1 })),
      http.put(url('/stores/s1'), () => problem({ status: 409, code: 'SHIFT_OVERLAP' }, 409)),
    )
    function Silent() {
      const m = useMutation({ mutationFn: () => api.put('/stores/{id}', { params: { path: { id: 's1' }, header: ifMatch(1) }, body: { name: 'x' } }), meta: { silent: true } })
      return <button onClick={() => m.mutate()}>{m.isError ? 'failed' : 'go'}</button>
    }
    const user = userEvent.setup()
    renderWithProviders(<Silent />, { wrappers: [QueryProvider] })
    await user.click(screen.getByRole('button', { name: 'go' }))
    await screen.findByRole('button', { name: 'failed' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
