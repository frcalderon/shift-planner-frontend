import { useState } from 'react'
import { useCan } from '../../auth'
import { Button } from '../../ui/Button'
import { AdjustBalanceDialog } from './AdjustBalanceDialog'
import { MovementsTable } from './MovementsTable'

/** Balance history section of the employee detail page: adjust button + movements table. */
export function BalanceHistory({ employeeId }: { employeeId: string }) {
  const canAdjust = useCan('balance.adjust')
  const [adjusting, setAdjusting] = useState(false)
  return (
    <section aria-labelledby="balance-history-heading" data-slot="balance-history" className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <h2 id="balance-history-heading" className="text-lg font-semibold text-slate-800">
          Balance history
        </h2>
        {canAdjust && (
          <Button variant="secondary" onClick={() => setAdjusting(true)}>
            Adjust balance
          </Button>
        )}
      </div>
      <MovementsTable employeeId={employeeId} />
      {adjusting && <AdjustBalanceDialog employeeId={employeeId} onClose={() => setAdjusting(false)} />}
    </section>
  )
}
