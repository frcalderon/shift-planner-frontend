import { useSearchParams, Link } from 'react-router'
import { errorMessage } from '../../api/errorMessages'
import { EmptyState } from '../../ui/EmptyState'
import { ErrorState } from '../../ui/ErrorState'
import { LoadingState } from '../../ui/LoadingState'
import { Pagination } from '../../ui/Pagination'
import { TextField } from '../../ui/TextField'
import type { BalanceMovement } from '../../api/types'
import { Balance } from '../employees/Balance'
import { useBalanceMovements, type MovementsQuery } from './api'
import {
  MOVEMENT_TYPE_LABELS,
  MOVEMENT_TYPES,
  dateRangeError,
  formatMovementDate,
  movementFiltersToParams,
  parseMovementFilters,
} from './filters'

function MovementReference({ movement }: { movement: BalanceMovement }) {
  const { type, storeId, year, weekNumber } = movement
  if (type !== 'WEEK_CLOSURE' || !storeId || year == null || weekNumber == null) return null
  return (
    <Link
      to={`/stores/${encodeURIComponent(storeId)}/weeks/${year}/${weekNumber}`}
      className="ml-2 text-blue-600 underline"
    >
      Week {weekNumber}, {year}
    </Link>
  )
}

/** Paginated balance movements of an employee, newest first. Filters and page live in the URL query string. */
export function MovementsTable({ employeeId }: { employeeId: string }) {
  const [params, setParams] = useSearchParams()
  const query = parseMovementFilters(params)
  const rangeError = dateRangeError(query)
  const movements = useBalanceMovements(employeeId, query, { enabled: !rangeError })

  const update = (changes: Partial<MovementsQuery>) =>
    // Any filter change goes back to the first page; a page change keeps the filters.
    setParams(movementFiltersToParams({ ...query, page: 0, ...changes }))

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label htmlFor="movement-type" className="block text-sm font-medium text-slate-700">
            Type
          </label>
          <select
            id="movement-type"
            value={query.type ?? ''}
            onChange={(event) => update({ type: MOVEMENT_TYPES.find((type) => type === event.target.value) })}
            className="block rounded border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
          >
            <option value="">All types</option>
            {MOVEMENT_TYPES.map((type) => (
              <option key={type} value={type}>
                {MOVEMENT_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </div>
        <TextField
          label="From"
          type="date"
          value={query.from ?? ''}
          onChange={(event) => update({ from: event.target.value || undefined })}
        />
        <TextField
          label="To"
          type="date"
          value={query.to ?? ''}
          error={rangeError}
          onChange={(event) => update({ to: event.target.value || undefined })}
        />
      </div>

      {rangeError ? null : movements.isPending ? (
        <LoadingState label="Loading movements…" />
      ) : movements.isError ? (
        <ErrorState message={errorMessage(movements.error)} onRetry={() => void movements.refetch()} />
      ) : movements.data.content.length === 0 ? (
        <EmptyState
          title="No movements"
          description={
            query.type || query.from || query.to
              ? 'No balance movements match these filters.'
              : 'This employee has no balance movements yet.'
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">Date</th>
                  <th scope="col" className="px-3 py-2 font-medium">Type</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Hours</th>
                  <th scope="col" className="px-3 py-2 font-medium">Reason</th>
                  <th scope="col" className="px-3 py-2 font-medium">Created by</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {movements.data.content.map((movement) => (
                  <tr key={movement.id}>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums">{formatMovementDate(movement.createdAt)}</td>
                    <td className="px-3 py-2">
                      {MOVEMENT_TYPE_LABELS[movement.type]}
                      <MovementReference movement={movement} />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Balance hours={movement.hours} />
                    </td>
                    <td className="px-3 py-2">{movement.reason}</td>
                    <td className="px-3 py-2">{movement.createdBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={query.page}
            totalPages={movements.data.page.totalPages}
            disabled={movements.isPlaceholderData}
            onPageChange={(page) => setParams(movementFiltersToParams({ ...query, page }))}
          />
        </>
      )}
    </div>
  )
}
