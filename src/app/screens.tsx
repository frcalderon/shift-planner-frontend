import { Link, Navigate, useParams } from 'react-router'
import { useEffect } from 'react'
import { LocalPlanner } from './LocalPlanner'
import { currentIsoWeek } from '../domain/isoWeek'
import { readLastStoreId, saveLastStoreId } from './lastStore'

// Placeholder screens; the real ones arrive with the stores/employees/planner issues.

function Placeholder({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h1 className="text-xl font-semibold text-slate-800">{title}</h1>
      {children}
    </section>
  )
}

export function StoresPage() {
  return <Placeholder title="Stores" />
}

export function StoreDetailPage() {
  const { storeId } = useParams()
  return <Placeholder title={`Store ${storeId}`} />
}

export function EmployeesPage() {
  return <Placeholder title="Employees" />
}

export function EmployeeDetailPage() {
  const { employeeId } = useParams()
  return <Placeholder title={`Employee ${employeeId}`} />
}

export function WeekPlannerPage() {
  const { storeId, year, week } = useParams()
  useEffect(() => {
    if (storeId) saveLastStoreId(storeId)
  }, [storeId])
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-slate-800">
        Store {storeId} - {year}-W{week}
      </h1>
      <LocalPlanner />
    </div>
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
