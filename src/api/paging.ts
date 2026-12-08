import type { PageMetadata } from './types'

/** Largest page size the API accepts. */
export const MAX_PAGE_SIZE = 100

/** Safety cap for `fetchAllPages`: at most this many pages are requested. */
export const DEFAULT_MAX_PAGES = 50

export type Page<T> = { content: T[]; page: PageMetadata }

/** Loads one page (0-based `page`, `size` ≤ `MAX_PAGE_SIZE`). */
export type PageFetcher<T> = (query: { page: number; size: number }) => Promise<Page<T>>

/**
 * Walks a paged list from page 0 and concatenates the content. Stops at the last page, on an empty page
 * or after `maxPages` (a cap against runaway loops); in the last case it throws instead of silently
 * returning a truncated list.
 */
export async function fetchAllPages<T>(
  fetchPage: PageFetcher<T>,
  options: { size?: number; maxPages?: number } = {},
): Promise<T[]> {
  const size = Math.min(Math.max(1, options.size ?? MAX_PAGE_SIZE), MAX_PAGE_SIZE)
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES
  const all: T[] = []
  for (let page = 0; page < maxPages; page++) {
    const result = await fetchPage({ page, size })
    all.push(...result.content)
    if (result.content.length === 0 || page + 1 >= result.page.totalPages) return all
  }
  throw new Error(`Paged list exceeds the cap of ${maxPages} pages of ${size} items.`)
}

/** For `{ items }` lists (not paged): returns the array. */
export function unwrapItems<T>(list: { items: T[] }): T[] {
  return list.items
}
