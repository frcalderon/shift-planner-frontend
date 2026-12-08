import { useRef, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { useCan, UserMenu } from '../auth'

const WEEK_ROUTE = /^\/stores\/[^/]+\/weeks(\/|$)/

const links = [
  // The planner lives at `/` (redirect) and at every week route.
  { to: '/', label: 'Planner', isActive: (path: string) => path === '/' || WEEK_ROUTE.test(path) },
  { to: '/stores', label: 'Stores', isActive: (path: string) => /^\/stores(\/|$)/.test(path) && !WEEK_ROUTE.test(path) },
  { to: '/employees', label: 'Employees', isActive: (path: string) => /^\/employees(\/|$)/.test(path) },
  {
    to: '/managers',
    label: 'Managers',
    isActive: (path: string) => /^\/managers(\/|$)/.test(path),
    adminOnly: true,
  },
]

function linkClass(isActive: boolean) {
  return `rounded px-3 py-1.5 text-sm font-medium ${
    isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
  }`
}

export function AppShell() {
  const { pathname } = useLocation()
  // The menu is open for the route it was opened on: navigating closes it.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const menuOpen = openOn === pathname
  const toggleRef = useRef<HTMLButtonElement>(null)
  const canManageManagers = useCan('managers.manage')
  const visibleLinks = links.filter((link) => !link.adminOnly || canManageManagers)

  return (
    <div className="min-h-screen bg-slate-50">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-slate-900 focus:shadow"
      >
        Skip to main content
      </a>
      <header
        className="border-b border-slate-200 bg-white"
        onKeyDown={(event) => {
          // Escape closes the open mobile menu and gives focus back to its toggle.
          if (event.key !== 'Escape' || !menuOpen) return
          setOpenOn(null)
          toggleRef.current?.focus()
        }}
      >
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
          <span className="text-lg font-semibold text-slate-800">Shift Planner</span>
          <button
            ref={toggleRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls="main-nav"
            onClick={() => setOpenOn(menuOpen ? null : pathname)}
            className="ml-auto rounded border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 md:hidden"
          >
            {menuOpen ? 'Close menu' : 'Menu'}
          </button>
          <nav
            id="main-nav"
            aria-label="Main"
            className={`${menuOpen ? 'flex' : 'hidden'} w-full flex-col gap-1 md:flex md:w-auto md:flex-row`}
          >
            {visibleLinks.map((link) => {
              const active = link.isActive(pathname)
              return (
                <Link
                  key={link.label}
                  to={link.to}
                  aria-current={active ? 'page' : undefined}
                  className={linkClass(active)}
                >
                  {link.label}
                </Link>
              )
            })}
          </nav>
          <div data-testid="user-menu-slot" className={`${menuOpen ? 'block' : 'hidden'} w-full md:ml-auto md:block md:w-auto`}>
            <UserMenu />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-[1600px] p-4 focus:outline-none">
        <Outlet />
      </main>
    </div>
  )
}
