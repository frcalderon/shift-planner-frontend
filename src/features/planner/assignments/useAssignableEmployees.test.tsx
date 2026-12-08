import { renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import type { Employee } from '../../../api/types'
import { config } from '../../../config'
import { composeWrappers, withAuth, withQuery } from '../../../test/render'
import { server } from '../../../test/server'
import { useAssignableEmployees } from './useAssignableEmployees'

vi.mock('../../../auth/keycloak', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/keycloak')>()),
  getAccessToken: async () => 'test-token',
}))

const employee = (n: number): Employee => ({
  id: `e${n}`,
  name: `Person ${n}`,
  email: `p${n}@example.com`,
  defaultContractedHours: 40,
  currentBalance: 0,
  version: 0,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
})

describe('useAssignableEmployees', () => {
  it('pages through every employee (size 100), filters on the client and skips the assigned ones', async () => {
    const everyone = Array.from({ length: 130 }, (_, i) => employee(i + 1))
    const requested: string[] = []
    server.use(
      http.get(`${config.apiBaseUrl}/employees`, ({ request }) => {
        const params = new URL(request.url).searchParams
        requested.push(`${params.get('page')}:${params.get('size')}`)
        const page = Number(params.get('page'))
        return HttpResponse.json({
          content: everyone.slice(page * 100, page * 100 + 100),
          page: { number: page, size: 100, totalElements: 130, totalPages: 2 },
        })
      }),
    )

    const wrapper = composeWrappers([withAuth(), withQuery()])
    const { result, rerender } = renderHook(({ assigned, query }) => useAssignableEmployees(assigned, query), {
      wrapper,
      initialProps: { assigned: ['e1'], query: '' },
    })
    expect(result.current.isPending).toBe(true)
    await waitFor(() => expect(result.current.isPending).toBe(false))

    expect(requested).toEqual(['0:100', '1:100'])
    expect(result.current.available).toHaveLength(129)
    expect(result.current.available.some((e) => e.id === 'e1')).toBe(false)

    rerender({ assigned: ['e1'], query: 'person 12' })
    // "person 12", "person 120".."person 129" (12 matches), no new request.
    expect(result.current.available.map((e) => e.name)).toContain('Person 125')
    expect(result.current.available).toHaveLength(11)
    expect(requested).toHaveLength(2)
  })
})
