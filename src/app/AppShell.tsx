import { Link, Outlet, useLocation } from 'react-router'
import { UserMenu } from '../auth'

const WEEK_ROUTE = /^\/stores\/[^/]+\/weeks(\/|$)/

const links = [
  // The planner lives at `/` (redirect) and at every week route.
  { to: '/', label: 'Planner', isActive: (path: string) => path === '/' || WEEK_ROUTE.test(path) },
  { to: '/stores', label: 'Stores', isActive: (path: string) => /^\/stores(\/|$)/.test(path) && !WEEK_ROUTE.test(path) },
  { to: '/employees', label: 'Employees', isActive: (path: string) => /^\/employees(\/|$)/.test(path) },
]

function linkClass(isActive: boolean) {
  return `rounded px-3 py-1.5 text-sm font-medium ${
    isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
  }`
}

export function AppShell() {
  const { pathname } = useLocation()
  return (
    <div className="min-h-screen min-w-[768px] bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center gap-6 px-4 py-2">
          <span className="text-lg font-semibold text-slate-800">Shift Planner</span>
          <nav aria-label="Main" className="flex gap-1">
            {links.map((link) => {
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
          <div data-testid="user-menu-slot" className="ml-auto">
            <UserMenu />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] p-4">
        <Outlet />
      </main>
    </div>
  )
}
