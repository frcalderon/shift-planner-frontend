import type { Manager } from '../../api/types'

/** Pure helpers of the manager-stores editor. */

/** Adds the id when absent, removes it when present. Keeps insertion order. */
export function toggleId(selected: readonly string[], id: string): string[] {
  return selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]
}

/** Stores whose name or address contains `query` (case-insensitive, trimmed). An empty query returns all of them. */
export function filterStores<T extends { name: string; address?: string | null }>(stores: readonly T[], query: string): T[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return [...stores]
  return stores.filter((store) => `${store.name} ${store.address ?? ''}`.toLowerCase().includes(needle))
}

/** What changes going from `original` to `selected` (order-insensitive, duplicates ignored). */
export function diffSelection(original: readonly string[], selected: readonly string[]): { added: string[]; removed: string[] } {
  const before = new Set(original)
  const after = new Set(selected)
  return { added: [...after].filter((id) => !before.has(id)), removed: [...before].filter((id) => !after.has(id)) }
}

export function hasChanges(original: readonly string[], selected: readonly string[]): boolean {
  const { added, removed } = diffSelection(original, selected)
  return added.length > 0 || removed.length > 0
}

/** The ids to send: the selection restricted to stores that exist (a deleted store would make the PUT fail with 404). */
export function idsToSave(selected: readonly string[], existing: readonly { id: string }[]): string[] {
  const known = new Set(existing.map((store) => store.id))
  return [...new Set(selected)].filter((id) => known.has(id))
}

/** "First Last", falling back to the username. */
export function managerDisplayName(manager: Pick<Manager, 'username' | 'firstName' | 'lastName'>): string {
  const full = [manager.firstName, manager.lastName].filter((part) => part && part.trim()).join(' ')
  return full || manager.username
}
