import { render, type RenderOptions, type RenderResult } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '../app/routes'
import type { ComponentType, ReactElement, ReactNode } from 'react'

/** A provider component that wraps the tree under test. */
export type Wrapper = ComponentType<{ children: ReactNode }>

type Options = Omit<RenderOptions, 'wrapper'> & {
  /** Extra providers, listed outermost first. */
  wrappers?: Wrapper[]
}

/**
 * Composes wrappers so the first one is the outermost.
 *
 * The query client (#8), auth (#5) and router wrappers are stubbed for now: they do not exist yet.
 * When they land, add them to `defaultWrappers` (or pass them per test through `wrappers`).
 */
const defaultWrappers: Wrapper[] = []

export function composeWrappers(wrappers: Wrapper[]): Wrapper {
  return function Composed({ children }) {
    return wrappers.reduceRight<ReactNode>((tree, Provider) => <Provider>{tree}</Provider>, children)
  }
}

export function renderWithProviders(ui: ReactElement, { wrappers = [], ...options }: Options = {}): RenderResult {
  return render(ui, { ...options, wrapper: composeWrappers([...defaultWrappers, ...wrappers]) })
}

/** Renders the app routes (shell included) in a memory router starting at `path`. */
export function renderRoute(path: string, options: Options = {}): RenderResult {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return renderWithProviders(<RouterProvider router={router} />, options)
}
