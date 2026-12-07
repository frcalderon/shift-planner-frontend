import { NavLink, Outlet } from 'react-router'

const links = [
  { to: '/', label: 'Planner', end: true },
  { to: '/stores', label: 'Stores', end: false },
  { to: '/employees', label: 'Employees', end: false },
]

function linkClass({ isActive }: { isActive: boolean }) {
  return `rounded px-3 py-1.5 text-sm font-medium ${
    isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
  }`
}

export function AppShell() {
  return (
    <div className="min-h-screen min-w-[768px] bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] items-center gap-6 px-4 py-2">
          <span className="text-lg font-semibold text-slate-800">Shift Planner</span>
          <nav aria-label="Main" className="flex gap-1">
            {links.map((link) => (
              <NavLink key={link.label} to={link.to} end={link.end} className={linkClass}>
                {link.label}
              </NavLink>
            ))}
          </nav>
          {/* User menu slot: placeholder until the auth issue (#5). */}
          <div data-testid="user-menu-slot" className="ml-auto text-sm text-slate-400" />
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] p-4">
        <Outlet />
      </main>
    </div>
  )
}
