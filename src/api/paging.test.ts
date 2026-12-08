import { describe, expect, it, vi } from 'vitest'
import { fetchAllPages, MAX_PAGE_SIZE, unwrapItems, type Page } from './paging'

const page = (items: number[], number: number, totalPages: number): Page<number> => ({
  content: items,
  page: { number, size: 2, totalElements: 5, totalPages },
})

describe('fetchAllPages', () => {
  it('concatenates every page starting at 0', async () => {
    const pages = [page([1, 2], 0, 3), page([3, 4], 1, 3), page([5], 2, 3)]
    const fetchPage = vi.fn(async ({ page }: { page: number; size: number }) => pages[page])
    await expect(fetchAllPages(fetchPage, { size: 2 })).resolves.toEqual([1, 2, 3, 4, 5])
    expect(fetchPage.mock.calls.map(([q]) => q)).toEqual([
      { page: 0, size: 2 },
      { page: 1, size: 2 },
      { page: 2, size: 2 },
    ])
  })

  it('makes one request for a single page and for an empty list', async () => {
    const fetchPage = vi.fn(async () => page([], 0, 0))
    await expect(fetchAllPages(fetchPage)).resolves.toEqual([])
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })

  it('clamps the size to the API maximum', async () => {
    const fetchPage = vi.fn(async () => page([1], 0, 1))
    await fetchAllPages(fetchPage, { size: 500 })
    expect(fetchPage).toHaveBeenCalledWith({ page: 0, size: MAX_PAGE_SIZE })
  })

  it('throws when the cap is exceeded instead of truncating', async () => {
    const fetchPage = vi.fn(async ({ page: n }: { page: number }) => page([n], n, 99))
    await expect(fetchAllPages(fetchPage, { maxPages: 3 })).rejects.toThrow(/cap of 3 pages/)
    expect(fetchPage).toHaveBeenCalledTimes(3)
  })
})

describe('unwrapItems', () => {
  it('returns the items array', () => {
    expect(unwrapItems({ items: ['a', 'b'] })).toEqual(['a', 'b'])
  })
})
