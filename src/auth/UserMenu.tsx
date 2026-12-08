import { useAuth } from './AuthContext'
import { useCurrentUser } from './useCurrentUser'

export function UserMenu() {
  const { logout } = useAuth()
  const user = useCurrentUser()

  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="font-medium text-slate-700">{user.username}</span>
      {user.roles.length > 0 && (
        <span aria-label="Roles" className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
          {user.roles.join(' · ')}
        </span>
      )}
      <button
        type="button"
        onClick={logout}
        className="rounded px-3 py-1.5 font-medium text-slate-600 hover:bg-slate-100"
      >
        Logout
      </button>
    </div>
  )
}
