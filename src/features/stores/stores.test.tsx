import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { STALE_VERSION_MESSAGE } from '../../api/errorMessages'
import type { Store } from '../../api/types'
import { QueryProvider } from '../../app/QueryProvider'
import { currentIsoWeek } from '../../domain/isoWeek'
import { config } from '../../config'
import { renderRoute } from '../../test/render'
import { server } from '../../test/server'

// The shared `api` asks Keycloak for a token: answer with a fake one.
vi.mock('../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const url = (path: string) => `${config.apiBaseUrl}${path}`
const problem = (body: object, status: number) =>
  HttpResponse.json(body, { status, headers: { 'Content-Type': 'application/problem+json' } })

const makeStore = (overrides: Partial<Store> = {}): Store => ({
  id: 's1',
  name: 'Downtown',
  address: '12 Main Street',
  version: 3,
  createdAt: '2026-01-01T00:00:00Z',
  createdBy: 'system',
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'system',
  ...overrides,
})

const pageOf = (content: Store[], number = 0, totalPages = 1) => ({
  content,
  page: { number, size: 20, totalElements: content.length, totalPages },
})

describe('stores list', () => {
  it('lists stores with their address', async () => {
    server.use(http.get(url('/stores'), () => HttpResponse.json(pageOf([makeStore(), makeStore({ id: 's2', name: 'Uptown', address: null })]))))
    renderRoute('/stores')
    expect(await screen.findByRole('link', { name: /Downtown/ })).toHaveAttribute('href', '/stores/s1')
    expect(screen.getByRole('link', { name: /Downtown/ })).toHaveTextContent('12 Main Street')
    expect(screen.getByRole('link', { name: /Uptown/ })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Pagination' })).not.toBeInTheDocument()
  })

  it('paginates with 0-based page requests', async () => {
    const pages: (string | null)[] = []
    server.use(
      http.get(url('/stores'), ({ request }) => {
        const page = new URL(request.url).searchParams.get('page')
        pages.push(page)
        return HttpResponse.json(
          page === '1' ? pageOf([makeStore({ id: 's21', name: 'Zeta' })], 1, 2) : pageOf([makeStore({ name: 'Alpha' })], 0, 2),
        )
      }),
    )
    const user = userEvent.setup()
    renderRoute('/stores')
    expect(await screen.findByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(await screen.findByText('Zeta')).toBeInTheDocument()
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
    expect(pages).toEqual(['0', '1'])
  })

  it('opens on the page given in the URL (1-based)', async () => {
    server.use(
      http.get(url('/stores'), ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get('page') === '1' ? pageOf([makeStore({ name: 'Zeta' })], 1, 2) : pageOf([], 0, 2),
        ),
      ),
    )
    renderRoute('/stores?page=2')
    expect(await screen.findByText('Zeta')).toBeInTheDocument()
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument()
  })

  it('shows an empty state with a create action', async () => {
    server.use(http.get(url('/stores'), () => HttpResponse.json(pageOf([]))))
    const user = userEvent.setup()
    renderRoute('/stores')
    expect(await screen.findByText('No stores yet')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create a store' }))
    expect(screen.getByRole('dialog', { name: 'New store' })).toBeInTheDocument()
  })

  it('shows an error state and retries', async () => {
    let calls = 0
    server.use(
      http.get(url('/stores'), () => (++calls === 1 ? problem({ status: 500, title: 'Boom' }, 500) : HttpResponse.json(pageOf([makeStore()])))),
    )
    const user = userEvent.setup()
    renderRoute('/stores')
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Downtown')).toBeInTheDocument()
  })
})

describe('create store', () => {
  const openForm = async () => {
    const user = userEvent.setup()
    server.use(http.get(url('/stores'), () => HttpResponse.json(pageOf([]))))
    renderRoute('/stores')
    await user.click(await screen.findByRole('button', { name: 'New store' }))
    return { user, dialog: screen.getByRole('dialog', { name: 'New store' }) }
  }

  it('validates on the client without calling the API', async () => {
    const post = vi.fn()
    server.use(http.post(url('/stores'), () => post()))
    const { user, dialog } = await openForm()
    await user.click(within(dialog).getByRole('button', { name: 'Create store' }))
    expect(within(dialog).getByRole('textbox', { name: /Name/ })).toHaveAccessibleDescription('Name is required.')
    await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'x'.repeat(101))
    await user.click(within(dialog).getByRole('button', { name: 'Create store' }))
    expect(within(dialog).getByText('Name must be at most 100 characters.')).toBeInTheDocument()
    expect(post).not.toHaveBeenCalled()
  })

  it('shows the field errors of a 400 next to the inputs', async () => {
    server.use(
      http.post(url('/stores'), () =>
        problem(
          {
            status: 400,
            title: 'Validation failed',
            errors: [
              { field: 'name', code: 'InvalidCharacter', message: 'bad' },
              { field: 'address', code: 'Size', message: 'bad' },
            ],
          },
          400,
        ),
      ),
    )
    const { user, dialog } = await openForm()
    await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'Down<town')
    await user.click(within(dialog).getByRole('button', { name: 'Create store' }))
    expect(await within(dialog).findByText('Contains characters that are not allowed.')).toBeInTheDocument()
    expect(within(dialog).getByText('The length is not within the allowed range.')).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox', { name: /Name/ })).toBeInvalid()
    // Editing a field clears its server error.
    await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'x')
    expect(within(dialog).queryByText('Contains characters that are not allowed.')).not.toBeInTheDocument()
  })

  it('shows other failures in a banner and keeps the dialog open', async () => {
    server.use(http.post(url('/stores'), () => problem({ status: 500, title: 'Boom' }, 500)))
    const { user, dialog } = await openForm()
    await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), 'Downtown')
    await user.click(within(dialog).getByRole('button', { name: 'Create store' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Something went wrong')
  })

  it('creates the store, sends trimmed values and opens its detail page', async () => {
    let body: unknown
    server.use(
      http.post(url('/stores'), async ({ request }) => {
        body = await request.json()
        return HttpResponse.json(makeStore({ id: 'new', name: 'Downtown', version: 0 }), { status: 201 })
      }),
      http.get(url('/stores/new'), () => HttpResponse.json(makeStore({ id: 'new', version: 0 }))),
    )
    const { user, dialog } = await openForm()
    await user.type(within(dialog).getByRole('textbox', { name: /Name/ }), '  Downtown ')
    await user.click(within(dialog).getByRole('button', { name: 'Create store' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Downtown' })).toBeInTheDocument()
    expect(body).toEqual({ name: 'Downtown', address: null })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Store "Downtown" created.')
  })
})

describe('store detail', () => {
  it('shows the data and the links to hours and the planner of the current week', async () => {
    server.use(http.get(url('/stores/s1'), () => HttpResponse.json(makeStore())))
    renderRoute('/stores/s1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Downtown' })).toBeInTheDocument()
    expect(screen.getByText('12 Main Street')).toBeInTheDocument()
    const { year, week } = currentIsoWeek()
    expect(screen.getByRole('link', { name: 'Default opening hours' })).toHaveAttribute('href', '/stores/s1/hours')
    expect(screen.getByRole('link', { name: 'Planner for this week' })).toHaveAttribute('href', `/stores/s1/weeks/${year}/${week}`)
  })

  it('shows a not-found state for a 404', async () => {
    server.use(http.get(url('/stores/missing'), () => problem({ status: 404, title: 'Not Found' }, 404)))
    renderRoute('/stores/missing')
    expect(await screen.findByText('Store not found')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to stores' })).toHaveAttribute('href', '/stores')
  })

  it('shows an error state with retry for other failures', async () => {
    let calls = 0
    server.use(
      http.get(url('/stores/s1'), () => (++calls === 1 ? problem({ status: 500, title: 'Boom' }, 500) : HttpResponse.json(makeStore()))),
    )
    const user = userEvent.setup()
    renderRoute('/stores/s1')
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Downtown' })).toBeInTheDocument()
  })
})

describe('edit store', () => {
  it('saves with If-Match and shows the new data', async () => {
    let ifMatch: string | null = null
    let body: unknown
    let current = makeStore()
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json(current)),
      http.put(url('/stores/s1'), async ({ request }) => {
        ifMatch = request.headers.get('If-Match')
        body = await request.json()
        current = makeStore({ name: 'Downtown 2', address: null, version: 4 })
        return HttpResponse.json(current)
      }),
    )
    const user = userEvent.setup()
    renderRoute('/stores/s1')
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit store' })
    const name = within(dialog).getByRole('textbox', { name: /Name/ })
    expect(name).toHaveValue('Downtown')
    await user.clear(name)
    await user.type(name, 'Downtown 2')
    await user.clear(within(dialog).getByRole('textbox', { name: 'Address' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Downtown 2' })).toBeInTheDocument()
    expect(ifMatch).toBe('3')
    expect(body).toEqual({ name: 'Downtown 2', address: null })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('No address')).toBeInTheDocument()
  })

  it('on 412 reloads the store, tells the user and retries with the new version', async () => {
    const ifMatches: (string | null)[] = []
    let gets = 0
    let current = makeStore()
    server.use(
      http.get(url('/stores/s1'), () => {
        gets++
        return HttpResponse.json(current)
      }),
      http.put(url('/stores/s1'), ({ request }) => {
        ifMatches.push(request.headers.get('If-Match'))
        if (ifMatches.length === 1) {
          current = makeStore({ name: 'Renamed elsewhere', version: 4 }) // someone else saved first
          return problem({ status: 412, title: 'Precondition Failed' }, 412)
        }
        current = makeStore({ name: 'Mine', version: 5 })
        return HttpResponse.json(current)
      }),
    )
    const user = userEvent.setup()
    renderRoute('/stores/s1', { wrappers: [QueryProvider] })
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit store' })
    const name = within(dialog).getByRole('textbox', { name: /Name/ })
    await user.clear(name)
    await user.type(name, 'Mine')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(STALE_VERSION_MESSAGE)).toBeInTheDocument()
    await waitFor(() => expect(gets).toBe(2))
    expect(screen.getByRole('dialog', { name: 'Edit store' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Mine' })).toBeInTheDocument()
    expect(ifMatches).toEqual(['3', '4'])
  })
})

describe('delete store', () => {
  const setup = async () => {
    const user = userEvent.setup()
    server.use(http.get(url('/stores/s1'), () => HttpResponse.json(makeStore())))
    renderRoute('/stores/s1')
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    return { user, dialog: await screen.findByRole('alertdialog', { name: 'Delete store?' }) }
  }

  it('does nothing when the confirmation is cancelled', async () => {
    const del = vi.fn()
    server.use(http.delete(url('/stores/s1'), () => del()))
    const { user, dialog } = await setup()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(del).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus()
  })

  it('deletes with If-Match after confirming and returns to the list', async () => {
    let ifMatch: string | null = null
    server.use(
      http.delete(url('/stores/s1'), ({ request }) => {
        ifMatch = request.headers.get('If-Match')
        return new HttpResponse(null, { status: 204 })
      }),
      http.get(url('/stores'), () => HttpResponse.json(pageOf([]))),
    )
    const { user, dialog } = await setup()
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('No stores yet')).toBeInTheDocument()
    expect(ifMatch).toBe('3')
    expect(screen.getByRole('status')).toHaveTextContent('Store "Downtown" deleted.')
  })

  it.each([
    ['STORE_HAS_ASSIGNMENTS', 'This store has weekly assignments and cannot be deleted.'],
    ['STORE_HAS_BALANCE_MOVEMENTS', 'This store has balance movements and cannot be deleted.'],
  ])('explains the 409 %s and stays on the page', async (code, message) => {
    server.use(http.delete(url('/stores/s1'), () => problem({ status: 409, title: 'Conflict', code }, 409)))
    const { user, dialog } = await setup()
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('heading', { level: 1, name: 'Downtown' })).toBeInTheDocument()
  })

  it('on 412 reloads the store and tells the user', async () => {
    let gets = 0
    server.use(
      http.get(url('/stores/s1'), () => HttpResponse.json(makeStore({ version: ++gets === 1 ? 3 : 4 }))),
      http.delete(url('/stores/s1'), () => problem({ status: 412, title: 'Precondition Failed' }, 412)),
    )
    const user = userEvent.setup()
    renderRoute('/stores/s1', { wrappers: [QueryProvider] })
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(STALE_VERSION_MESSAGE)).toBeInTheDocument()
    await waitFor(() => expect(gets).toBe(2))
    expect(screen.getByRole('heading', { level: 1, name: 'Downtown' })).toBeInTheDocument()
  })
})
