import { useCallback, useEffect, useMemo, useState } from 'react'
import { format as formatDate } from 'date-fns'
import { ChevronDown, StickyNote } from 'lucide-react'
import { expensesRemote } from '@/api/expensesRemote'
import { intervalsRemote } from '@/api/intervalsRemote'
import { MonthPicker } from '@/components/reports/MonthPicker'
import { HoursCalendar } from '@/components/stats/HoursCalendar'
import { CompleteIntervalDialog } from '@/components/intervals/CompleteIntervalDialog'
import { Input } from '@/components/ui/input'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { Label } from '@/components/ui/label'
import { StatusChip } from '@/components/ui/status-chip'
import { SwipeToDelete } from '@/components/ui/swipe-to-delete'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useSettings } from '@/hooks/useSettings'
import { useDictionaries } from '@/hooks/useDictionaries'
import { useIntervals } from '@/hooks/useIntervals'
import { useI18n } from '@/hooks/useI18n'
import {
  formatDecimalHoursAsClock,
  formatDuration,
  formatHoursMinutes,
  getTimeRangeParts,
  todayDateString,
} from '@/utils/timeDisplay'
import { monthLabel } from '@/utils/dateHelpers'
import { formatDecimal } from '@/utils/formatNumber'
import { SoftDivider } from '@/components/ui/soft-divider'
import {
  formatFillSummary,
  getIntervalFillState,
  slavicPluralForm,
} from '@/utils/intervalFill'
import {
  aggregateCategoryAndWorkStats,
  computeStatsMetrics,
  filterAndSortIntervals,
  groupByMonthThenDay,
  hoursByDayMap,
  monthBounds,
  monthlyAggregates,
  monthsInRange,
  type IntervalWithWorks,
  type SortKey,
} from '@/utils/statsMetrics'
import type { TimeEntry } from '@/db/types'
import {
  OPEN_STATS_MONTH_EVENT,
  clearOpenStatsMonth,
  consumeOpenStatsMonth,
} from '@/lib/statsIntent'
import { cn } from '@/lib/utils'

type PeriodMode = 'all' | 'month' | 'day' | 'range'

function currentYearMonth() {
  const d = new Date()
  return { year: d.getFullYear(), month: d.getMonth() + 1 }
}

function MetricStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 md:flex-1">
      {/* Phone: label | value on one row */}
      <div className="flex items-baseline justify-between gap-3 md:hidden">
        <p className="section-label m-0 min-w-0 truncate">{label}</p>
        <p className="m-0 shrink-0 text-sm font-bold tabular-nums tracking-tight text-primary-soft">
          {value}
        </p>
      </div>
      {/* Desktop: stacked, fixed 2px gap (no flex stretch / utility fights) */}
      <div
        className="hidden flex-col items-center text-center md:flex"
        style={{ gap: 10 }}
      >
        <p className="m-0 text-sm font-semibold leading-none tracking-tight text-foreground">
          {label}
        </p>
        <p className="m-0 text-xl font-bold leading-none tabular-nums tracking-tight text-primary-soft">
          {value}
        </p>
      </div>
    </div>
  )
}

function StatsCompletedRow({
  entry,
  workCount,
  currency,
  hourlyRate,
  onEdit,
  onDelete,
}: {
  entry: TimeEntry
  workCount: number
  currency: string
  hourlyRate: number
  onEdit: (e: TimeEntry) => void
  onDelete: (id: string) => void
}) {
  const { t } = useI18n()

  const amount = (entry.totalSeconds / 3600) * entry.coefficient * hourlyRate
  const range = getTimeRangeParts(entry.start, entry.end)
  const hasNotes = Boolean(entry.notes?.trim())
  const title = entry.title?.trim()
  const fill = getIntervalFillState(entry, workCount)
  const fillSummary = formatFillSummary(fill, {
    empty: t('fill.empty'),
    works: (n) => {
      const form = slavicPluralForm(n)
      const key =
        form === 'one'
          ? 'fill.worksOne'
          : form === 'few'
            ? 'fill.worksFew'
            : 'fill.worksMany'
      return t(key, { n: String(n) })
    },
  })

  return (
    <li className="min-w-0">
      <SwipeToDelete
        className="min-w-0 w-full !rounded-[31px]"
        onDelete={() => onDelete(entry.id)}
        deleteAriaLabel={t('common.delete')}
        onTap={() => onEdit(entry)}
        contentClassName="surface-card flex min-w-0 w-full cursor-pointer items-center justify-between gap-2 !rounded-[31px] py-3 pl-5 pr-4 select-none sm:gap-3"
      >
        <div
          title={t('timer.swipeDelete')}
          aria-label={t('common.edit')}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 outline-none sm:gap-3"
        >
          <div className="min-w-0 flex-1 space-y-1 overflow-hidden">
            <p className="flex min-w-0 items-center text-sm font-medium">
              {range.dateLabel ? (
                <span className="shrink-0 tabular-nums">{range.dateLabel}</span>
              ) : null}
              {title ? (
                <>
                  {range.dateLabel ? <SoftDivider /> : null}
                  <span className="min-w-0 truncate">{title}</span>
                </>
              ) : null}
              {hasNotes ? (
                <StickyNote
                  className="ml-1.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-label={t('list.notesIndicator')}
                />
              ) : null}
            </p>
            <div className="min-w-0 space-y-0.5 text-xs text-muted-foreground tabular-nums">
              <p className="min-w-0 break-words [overflow-wrap:anywhere]">
                {range.timeLabel}
              </p>
              <p className="flex flex-wrap items-center">
                <span>{formatDuration(entry.totalSeconds)}</span>
                {entry.coefficient !== 1 ? (
                  <>
                    <SoftDivider />
                    <span>×{formatDecimal(entry.coefficient)}</span>
                  </>
                ) : null}
                {hourlyRate > 0 ? (
                  <>
                    <SoftDivider />
                    <span>
                      {amount.toFixed(2)} {currency}
                    </span>
                  </>
                ) : null}
              </p>
            </div>
          </div>
          <StatusChip
            className="max-w-[9.5rem] shrink"
            label={fillSummary}
            tone={fill.needsWorks ? 'warn' : 'ok'}
          />
        </div>
      </SwipeToDelete>
    </li>
  )
}

export function StatsPage() {
  const { t, locale, dateFnsLocale } = useI18n()
  const now = useMemo(() => currentYearMonth(), [])
  const today = todayDateString()
  const { settings } = useSettings()
  const { items: categories } = useDictionaries('categories')
  const { items: descriptions } = useDictionaries('descriptions')
  const { updateInterval, remove } = useIntervals()

  const [year, setYear] = useState(now.year)
  const [month, setMonth] = useState(now.month)
  const [mode, setMode] = useState<PeriodMode>('all')
  const [selectedDay, setSelectedDay] = useState<string | null>(today)
  const [rangeFrom, setRangeFrom] = useState<string | null>(null)
  const [rangeTo, setRangeTo] = useState<string | null>(null)
  const [rangePicking, setRangePicking] = useState<'from' | 'to'>('from')

  const [allItems, setAllItems] = useState<IntervalWithWorks[]>([])
  const [loading, setLoading] = useState(false)
  const [statsPanel, setStatsPanel] = useState<'filters' | 'summary' | null>(
    null,
  )
  const filtersOpen = statsPanel === 'filters'
  const summaryOpen = statsPanel === 'summary'
  const toggleStatsPanel = (panel: 'filters' | 'summary') => {
    setStatsPanel((cur) => (cur === panel ? null : panel))
  }
  const [expensesSum, setExpensesSum] = useState(0)

  const [coefFrom, setCoefFrom] = useState('')
  const [coefTo, setCoefTo] = useState('')
  const [categoryId, setCategoryId] = useState<string>('all')
  const [sort, setSort] = useState<SortKey>('date')

  const [editTarget, setEditTarget] = useState<TimeEntry | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const categoryName = useCallback(
    (id: string) =>
      categories.find((c) => c.id === id)?.name ?? t('stats.untitled'),
    [categories, t],
  )
  const descriptionName = useCallback(
    (id: string) =>
      descriptions.find((d) => d.id === id)?.name ?? t('stats.untitled'),
    [descriptions, t],
  )

  const formatDayLabel = (date: string): string => {
    try {
      return formatDate(new Date(`${date}T12:00:00`), 'EEE, d MMMM', {
        locale: dateFnsLocale,
      })
    } catch {
      return date
    }
  }

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const rows = await intervalsRemote.listAllCompleted()
      setAllItems(rows)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const openCurrentMonth = useCallback(() => {
    const n = currentYearMonth()
    setYear(n.year)
    setMonth(n.month)
    setMode('month')
    setSelectedDay(null)
    setRangeFrom(null)
    setRangeTo(null)
    setRangePicking('from')
  }, [])

  useEffect(() => {
    if (consumeOpenStatsMonth()) openCurrentMonth()
    const onOpen = () => {
      clearOpenStatsMonth()
      openCurrentMonth()
    }
    window.addEventListener(OPEN_STATS_MONTH_EVENT, onOpen)
    return () => {
      window.removeEventListener(OPEN_STATS_MONTH_EVENT, onOpen)
    }
  }, [openCurrentMonth])

  const monthBound = useMemo(() => monthBounds(year, month), [year, month])

  const periodBounds = useMemo(() => {
    if (mode === 'all') {
      if (allItems.length === 0) return { from: today, to: today }
      const dates = allItems.map((i) => i.entry.date).sort()
      return { from: dates[0]!, to: dates[dates.length - 1]! }
    }
    if (mode === 'day' && selectedDay) {
      return { from: selectedDay, to: selectedDay }
    }
    if (mode === 'range' && rangeFrom && rangeTo) {
      const lo = rangeFrom <= rangeTo ? rangeFrom : rangeTo
      const hi = rangeFrom <= rangeTo ? rangeTo : rangeFrom
      return { from: lo, to: hi }
    }
    return monthBound
  }, [mode, selectedDay, rangeFrom, rangeTo, monthBound, allItems, today])

  useEffect(() => {
    let cancelled = false
    const months = monthsInRange(periodBounds.from, periodBounds.to)
    if (months.length === 0) {
      setExpensesSum(0)
      return
    }
    void (async () => {
      try {
        const totals = await Promise.all(
          months.map(({ year: y, month: m }) =>
            expensesRemote.listMonth(y, m).then((r) => r.total),
          ),
        )
        if (!cancelled) {
          setExpensesSum(totals.reduce((s, n) => s + n, 0))
        }
      } catch (e) {
        console.error(e)
        if (!cancelled) setExpensesSum(0)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [periodBounds.from, periodBounds.to])

  const periodItems = useMemo(() => {
    if (mode === 'all') return allItems
    return allItems.filter(
      (i) => i.entry.date >= periodBounds.from && i.entry.date <= periodBounds.to,
    )
  }, [mode, allItems, periodBounds])

  const coefBounds = useMemo(() => {
    if (periodItems.length === 0) return null
    let min = Infinity
    let max = -Infinity
    for (const { entry } of periodItems) {
      const c = entry.coefficient
      if (!Number.isFinite(c)) continue
      min = Math.min(min, c)
      max = Math.max(max, c)
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return null
    return { min, max }
  }, [periodItems])

  const coefFilterActive = coefBounds != null

  useEffect(() => {
    setCoefFrom('')
    setCoefTo('')
  }, [mode, periodBounds.from, periodBounds.to])

  const filtered = useMemo(() => {
    let coefMin: number | undefined
    let coefMax: number | undefined
    if (coefFilterActive && coefBounds) {
      const fromRaw = coefFrom.trim()
      const toRaw = coefTo.trim()
      coefMin = fromRaw === '' ? coefBounds.min : Number(fromRaw)
      coefMax = toRaw === '' ? coefBounds.max : Number(toRaw)
      if (!Number.isFinite(coefMin)) coefMin = coefBounds.min
      if (!Number.isFinite(coefMax)) coefMax = coefBounds.max
    }
    return filterAndSortIntervals(periodItems, {
      coefMin,
      coefMax,
      categoryId: categoryId === 'all' ? null : categoryId,
      sort,
      hourlyRate: settings.hourlyRate,
    })
  }, [
    periodItems,
    coefFilterActive,
    coefBounds,
    coefFrom,
    coefTo,
    categoryId,
    sort,
    settings.hourlyRate,
  ])

  const metrics = useMemo(
    () =>
      computeStatsMetrics(filtered, {
        hourlyRate: settings.hourlyRate,
        taxRate: settings.taxRate,
        expensesSum,
      }),
    [filtered, settings.hourlyRate, settings.taxRate, expensesSum],
  )

  const categoryWorkStats = useMemo(
    () => aggregateCategoryAndWorkStats(filtered, settings.hourlyRate),
    [filtered, settings.hourlyRate],
  )

  const topCategories = useMemo(
    () => categoryWorkStats.categories.slice(0, 8),
    [categoryWorkStats.categories],
  )
  const topWorks = useMemo(
    () => categoryWorkStats.works.slice(0, 10),
    [categoryWorkStats.works],
  )

  const monthChart = useMemo(
    () =>
      monthlyAggregates(
        allItems,
        settings.hourlyRate,
        now.year,
        now.month,
        12,
      ),
    [allItems, settings.hourlyRate, now.year, now.month],
  )

  const monthChartMaxSeconds = useMemo(
    () => Math.max(1, ...monthChart.map((m) => m.totalSeconds)),
    [monthChart],
  )

  const topCategoryMaxSeconds = useMemo(
    () => Math.max(1, ...topCategories.map((c) => c.seconds)),
    [topCategories],
  )
  const topWorksMaxSeconds = useMemo(
    () => Math.max(1, ...topWorks.map((w) => w.seconds)),
    [topWorks],
  )

  const calendarItems = useMemo(() => {
    return allItems.filter(
      (i) => i.entry.date >= monthBound.from && i.entry.date <= monthBound.to,
    )
  }, [allItems, monthBound])

  const dayHours = useMemo(() => hoursByDayMap(calendarItems), [calendarItems])
  const grouped = useMemo(() => groupByMonthThenDay(filtered), [filtered])

  const handleCalendarSelect = (key: string) => {
    if (mode === 'range') {
      // Second tap on the start day clears the range.
      if (rangeFrom === key) {
        setRangeFrom(null)
        setRangeTo(null)
        setRangePicking('from')
        return
      }
      if (rangePicking === 'from' || !rangeFrom) {
        setRangeFrom(key)
        setRangeTo(null)
        setRangePicking('to')
      } else {
        setRangeTo(key)
        setRangePicking('from')
      }
      return
    }
    setSelectedDay(key)
    setMode('day')
  }

  useEffect(() => {
    if (mode !== 'range' || (!rangeFrom && !rangeTo)) return
    if (editTarget != null || deleteId != null) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setRangeFrom(null)
      setRangeTo(null)
      setRangePicking('from')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [mode, rangeFrom, rangeTo, editTarget, deleteId])

  const selectMonthFromChart = (y: number, m: number) => {
    setYear(y)
    setMonth(m)
    setMode('month')
    setSelectedDay(null)
    setRangeFrom(null)
    setRangeTo(null)
    setRangePicking('from')
  }

  return (
    <div className="grid min-w-0 max-w-full gap-6 overflow-x-clip">
      <header className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-wide text-primary-soft/90 dark:text-foreground">
          {t('stats.title')}
        </h1>
      </header>

      <SegmentedControl
        fullWidth
        className="min-w-0 max-w-full"
        value={mode}
        onChange={(key) => {
          setMode(key)
          if (key === 'day' && !selectedDay) setSelectedDay(today)
          if (key === 'range') setRangePicking('from')
        }}
        options={[
          { value: 'all', label: t('stats.mode.all') },
          { value: 'month', label: t('stats.mode.month') },
          { value: 'day', label: t('stats.mode.day') },
          { value: 'range', label: t('stats.mode.range') },
        ]}
      />

      {mode !== 'all' && (
        <div key={mode} className="grid min-w-0 gap-3 animate-fade-up">
          <MonthPicker
            year={year}
            month={month}
            onChange={({ year: y, month: m }) => {
              setYear(y)
              setMonth(m)
              if (mode === 'day') setSelectedDay(null)
              if (mode === 'range') {
                setRangeFrom(null)
                setRangeTo(null)
                setRangePicking('from')
              }
            }}
          />
          <HoursCalendar
            year={year}
            month={month}
            hoursByDay={dayHours}
            selectedDate={mode === 'day' ? selectedDay : null}
            rangeFrom={mode === 'range' ? rangeFrom : null}
            rangeTo={mode === 'range' ? rangeTo : null}
            onSelectDate={handleCalendarSelect}
          />
        </div>
      )}

      {mode === 'all' && (
        <section className="surface-card grid min-w-0 gap-3 overflow-hidden px-4 py-4">
          <h2 className="section-label">{t('stats.monthsChart')}</h2>
          <div className="flex h-32 min-w-0 w-full items-end gap-1 overflow-hidden sm:gap-1.5">
            {monthChart.map((m) => {
              const pct = (m.totalSeconds / monthChartMaxSeconds) * 100
              const intensity =
                m.totalSeconds > 0 && monthChartMaxSeconds > 0
                  ? Math.max(0.2, m.totalSeconds / monthChartMaxSeconds)
                  : 0
              const shortLabel = monthLabel(m.year, m.month, locale).slice(0, 3)
              return (
                <button
                  key={m.key}
                  type="button"
                  className={cn(
                    'group flex min-w-0 flex-1 flex-col items-center gap-1.5 overflow-hidden',
                    'focus-visible:outline-none focus-visible:ring-0',
                  )}
                  onClick={() => selectMonthFromChart(m.year, m.month)}
                  aria-label={`${monthLabel(m.year, m.month, locale)}: ${formatHoursMinutes(m.totalSeconds)}`}
                >
                  <div className="flex h-24 w-full min-w-0 items-end justify-center">
                    <div
                      className={cn(
                        'w-full max-w-8 rounded-full transition-[height,background-color] duration-[280ms] ease-[var(--ease-out-soft)]',
                        m.totalSeconds === 0 && 'min-h-0.5 bg-muted',
                      )}
                      style={{
                        height: `${Math.max(m.totalSeconds > 0 ? 4 : 2, pct)}%`,
                        ...(m.totalSeconds > 0
                          ? {
                              backgroundColor: `hsl(var(--primary) / ${intensity})`,
                            }
                          : undefined),
                      }}
                    />
                  </div>
                  <span className="w-full truncate text-center text-[10px] tabular-nums capitalize text-muted-foreground">
                    {shortLabel}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      <div className="surface-card min-w-0 w-full overflow-hidden">
        <div className="grid min-w-0 grid-cols-2">
          <button
            type="button"
            className="flex min-w-0 items-center justify-between gap-2 px-4 py-3 text-left"
            onClick={() => toggleStatsPanel('filters')}
            aria-expanded={filtersOpen}
          >
            <span className="min-w-0 truncate font-medium">{t('stats.filters')}</span>
            <ChevronDown
              className={cn(
                'h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-300 ease-[var(--ease-out-soft)]',
                filtersOpen && 'rotate-180',
              )}
            />
          </button>
          <button
            type="button"
            className="flex min-w-0 items-center justify-between gap-2 border-l border-border/60 px-4 py-3 text-left"
            onClick={() => toggleStatsPanel('summary')}
            aria-expanded={summaryOpen}
          >
            <span className="min-w-0 truncate font-medium">{t('stats.summary')}</span>
            <ChevronDown
              className={cn(
                'h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-300 ease-[var(--ease-out-soft)]',
                summaryOpen && 'rotate-180',
              )}
            />
          </button>
        </div>

        {filtersOpen && (
          <div
            key="filters"
            className="grid min-w-0 gap-4 border-t border-border/60 px-4 py-4 animate-fade-up"
          >
            <div className="min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Label>{t('stats.coefficient')}</Label>
                {!coefFilterActive && (
                  <span className="text-xs text-muted-foreground">{t('stats.noCoefData')}</span>
                )}
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <Input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min={0}
                  disabled={!coefFilterActive}
                  value={coefFrom}
                  onChange={(e) => setCoefFrom(e.target.value)}
                  placeholder={t('stats.coefFrom')}
                  aria-label={t('stats.coefFromAria')}
                  className="min-w-0 flex-1 tabular-nums"
                />
                <span className="shrink-0 text-muted-foreground" aria-hidden>
                  —
                </span>
                <Input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min={0}
                  disabled={!coefFilterActive}
                  value={coefTo}
                  onChange={(e) => setCoefTo(e.target.value)}
                  placeholder={t('stats.coefTo')}
                  aria-label={t('stats.coefToAria')}
                  className="min-w-0 flex-1 tabular-nums"
                />
              </div>
              {coefFilterActive && coefBounds && (
                <p className="text-xs text-muted-foreground">
                  {t('stats.coefBoundsHint', {
                    min: coefBounds.min,
                    max: coefBounds.max,
                  })}
                </p>
              )}
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label>{t('stats.category')}</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger className="w-full min-w-0">
                    <SelectValue placeholder={t('common.all')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t('stats.categoryAll')}</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label>{t('stats.sort')}</Label>
                <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
                  <SelectTrigger className="w-full min-w-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="date">{t('stats.sort.date')}</SelectItem>
                    <SelectItem value="duration">{t('stats.sort.duration')}</SelectItem>
                    <SelectItem value="coefficient">{t('stats.sort.coefficient')}</SelectItem>
                    <SelectItem value="amount">{t('stats.sort.amount')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        )}

        {summaryOpen && (
          <div
            key="summary"
            className="grid gap-5 border-t border-border/60 px-4 py-4 animate-fade-up"
          >
            <div
              className="flex min-w-0 flex-col gap-3 md:flex-row md:items-start md:justify-between md:gap-4"
              aria-label={t('stats.summary')}
            >
              <MetricStat
                label={
                  mode === 'all'
                    ? t('stats.metric.totalHoursAll')
                    : t('stats.metric.totalHoursPeriod')
                }
                value={formatHoursMinutes(metrics.totalSeconds)}
              />
              <MetricStat
                label={t('stats.metric.avgPerWorkedDay')}
                value={formatDecimalHoursAsClock(metrics.avgHoursPerWorkedDay)}
              />
              <MetricStat
                label={t('stats.metric.avgCoef')}
                value={metrics.weightedAvgCoefficient.toFixed(2)}
              />
              <MetricStat
                label={t('stats.metric.earned')}
                value={`${metrics.earned.toFixed(2)} ${settings.currency}`}
              />
            </div>

            {topCategories.length > 0 && (
              <section className="mt-3 grid gap-2.5">
                <h3 className="section-label">{t('stats.topCategories')}</h3>
                <ul className="grid gap-2.5">
                  {topCategories.map((c) => (
                    <li key={c.categoryId} className="grid gap-1">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate font-medium">
                          {categoryName(c.categoryId)}
                        </span>
                        <span className="shrink-0 tabular-nums text-primary-soft">
                          {formatHoursMinutes(c.seconds)}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary/70"
                          style={{
                            width: `${(c.seconds / topCategoryMaxSeconds) * 100}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {topWorks.length > 0 && (
              <section className="mt-3 grid gap-2.5">
                <h3 className="section-label">{t('stats.topWorks')}</h3>
                <ul className="grid gap-2.5">
                  {topWorks.map((w) => (
                    <li key={`${w.categoryId}\0${w.descriptionId}`} className="grid gap-1">
                      <div className="flex items-baseline justify-between gap-2 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {descriptionName(w.descriptionId)}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {categoryName(w.categoryId)}
                          </p>
                        </div>
                        <span className="shrink-0 tabular-nums text-primary-soft">
                          {formatHoursMinutes(w.seconds)}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary/70"
                          style={{
                            width: `${(w.seconds / topWorksMaxSeconds) * 100}%`,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>

      {loading && <p className="text-sm text-muted-foreground">{t('common.loading')}</p>}

      <section className="grid min-w-0 gap-4">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h2 className="section-label min-w-0 truncate">
            {mode === 'all' ? t('stats.list.all') : t('stats.list.period')}
          </h2>
          <span className="count-chip shrink-0">
            {filtered.length}
          </span>
        </div>

        {filtered.length === 0 ? (
          <div className="surface-card !rounded-[31px] px-5 py-8 text-center text-sm text-muted-foreground">
            {t('stats.listEmpty')}
          </div>
        ) : (
          <div className="grid min-w-0 gap-5">
            {grouped.map((monthGroup) => (
              <div key={monthGroup.key} className="grid min-w-0 gap-3">
                <div className="flex min-w-0 items-baseline justify-between gap-3 border-b border-border/60 pb-2">
                  <h3 className="min-w-0 truncate text-base font-semibold">
                    {monthLabel(monthGroup.year, monthGroup.month, locale)}
                  </h3>
                  <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                    {formatDuration(monthGroup.totalSeconds)}
                  </span>
                </div>
                {monthGroup.days.map((day) => (
                  <div key={day.date} className="grid min-w-0 gap-2 pl-0 sm:pl-1">
                    <div className="flex min-w-0 items-baseline justify-between gap-3">
                      <h4 className="min-w-0 truncate text-sm font-medium text-primary-soft/90 capitalize">
                        {formatDayLabel(day.date)}
                      </h4>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {formatDuration(day.totalSeconds)}
                      </span>
                    </div>
                    <ul className="grid min-w-0 gap-2">
                      {day.items.map(({ entry, workItems }) => (
                        <StatsCompletedRow
                          key={entry.id}
                          entry={entry}
                          workCount={workItems.length}
                          currency={settings.currency}
                          hourlyRate={settings.hourlyRate}
                          onEdit={setEditTarget}
                          onDelete={setDeleteId}
                        />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      <CompleteIntervalDialog
        open={editTarget != null}
        entry={editTarget}
        dialogTitle={t('completeDialog.editTitle')}
        editTime
        displaySeconds={editTarget?.totalSeconds}
        onOpenChange={(open) => {
          if (!open) setEditTarget(null)
        }}
        onSubmit={async (payload) => {
          if (!editTarget) return
          await updateInterval(editTarget.id, {
            title: payload.title,
            coefficient: payload.coefficient,
            workItems: payload.workItems,
            start: payload.start,
            end: payload.end ?? null,
            notes: payload.notes ?? null,
          })
          await reload()
        }}
      />

      <AlertDialog
        open={deleteId != null}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('stats.deleteTitle')}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!deleteId) return
                void remove(deleteId).then(() => reload())
              }}
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
