import { useParams } from 'react-router'
import { parseIsoWeek, type IsoWeek } from '../../domain/isoWeek'

/** `:storeId` and the validated `:year/:week` of the route. `week` is null when the URL does not hold a real ISO week. */
export function useWeekParams(): { storeId: string; week: IsoWeek | null } {
  const { storeId = '', year = '', week = '' } = useParams()
  return { storeId, week: parseIsoWeek(year, week) }
}

export function weekPath(storeId: string, week: IsoWeek): string {
  return `/stores/${encodeURIComponent(storeId)}/weeks/${week.year}/${week.week}`
}
