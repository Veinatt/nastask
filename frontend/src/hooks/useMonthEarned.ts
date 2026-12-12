import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/db'
import { useActiveIntervals } from '@/hooks/useActiveIntervals'
import { useSettings } from '@/hooks/useSettings'
import { monthBounds } from '@/utils/statsMetrics'
import { todayDateString } from '@/utils/timeDisplay'

/** Month-to-date earned (completed + live active seconds). */
export function useMonthEarned() {
  const { settings } = useSettings()
  const { views } = useActiveIntervals()

  const today = todayDateString()
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const { from, to } = useMemo(() => monthBounds(year, month), [year, month])

  const monthEntries =
    useLiveQuery(
      () => db.timeEntries.where('date').between(from, to, true, true).toArray(),
      [from, to],
    ) ?? []

  const earned = useMemo(() => {
    const rate = settings.hourlyRate
    const liveById = new Map(views.map((v) => [v.id, v.displaySeconds]))
    let sum = 0
    for (const entry of monthEntries) {
      const seconds =
        entry.end == null
          ? (liveById.get(entry.id) ?? entry.totalSeconds)
          : entry.totalSeconds
      sum += (seconds / 3600) * entry.coefficient * rate
    }
    return sum
  }, [monthEntries, views, settings.hourlyRate])

  return {
    earned,
    currency: settings.currency,
    label: `${earned.toFixed(2)} ${settings.currency}`,
  }
}
