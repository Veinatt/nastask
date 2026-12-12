/** Open stats on the current calendar month (header earned tap). */

let pendingMonth = false

export const OPEN_STATS_MONTH_EVENT = 'open-stats-month'

export function requestOpenStatsMonth(): void {
  pendingMonth = true
  window.dispatchEvent(new Event(OPEN_STATS_MONTH_EVENT))
}

/** True once if a month-open was requested (clears the flag). */
export function consumeOpenStatsMonth(): boolean {
  if (!pendingMonth) return false
  pendingMonth = false
  return true
}

/** Clear pending after a live listener handled the event. */
export function clearOpenStatsMonth(): void {
  pendingMonth = false
}
