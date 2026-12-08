import { Link, Navigate } from 'react-router'
import { currentIsoWeek } from '../domain/isoWeek'
import { readLastStoreId } from './lastStore'

// Placeholder screens; the real ones arrive with the stores/employees/planner issues.

function Placeholder({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h1 className="text-xl font-semibold text-slate-800">{title}</h1>
      {children}
    </section>
  )
}

export function NotFoundPage() {
  return (
    <Placeholder title="Page not found">
      <p className="text-slate-600">The page you are looking for does not exist.</p>
      <Link to="/stores" className="text-blue-600 underline">
        Go to stores
      </Link>
    </Placeholder>
  )
}

export function HomeRedirect() {
  const storeId = readLastStoreId()
  if (!storeId) return <Navigate to="/stores" replace />
  const { year, week } = currentIsoWeek()
  return <Navigate to={`/stores/${encodeURIComponent(storeId)}/weeks/${year}/${week}`} replace />
}
