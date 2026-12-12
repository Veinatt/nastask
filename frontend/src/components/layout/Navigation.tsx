import { cn } from '@/lib/utils'
import { useI18n } from '@/hooks/useI18n'
import { useMonthEarned } from '@/hooks/useMonthEarned'
import { NAV_ITEMS } from '@/components/layout/navItems'
import { useAppTab, type AppTab } from '@/components/layout/AppTabContext'
import { useMemoryOpen } from '@/components/memory/MemoryOpenContext'
import { SyncStatusIcon } from '@/components/layout/SyncStatusBanner'
import { useTripleTap } from '@/hooks/useTripleTap'
import { MobileDock } from '@/components/layout/MobileDock'
import { requestOpenStatsMonth } from '@/lib/statsIntent'

/** Brand gradient only — size comes from parent / inline style / text-* class.
 *  `.logo` in index.css paints primary → brand-end (both from --brand-*). */
export const APP_LOGO_GRADIENT = 'logo font-bold tracking-tight'

/** Nav wordmark (fixed text-lg). */
export const APP_LOGO_CLASS = cn(
  APP_LOGO_GRADIENT,
  'cursor-default select-none text-lg',
)

type Props = {
  className?: string
}

export function Navigation({ className }: Props) {
  const { t } = useI18n()
  const { tab, setTab } = useAppTab()
  const { openMemory } = useMemoryOpen()
  const onLogoTap = useTripleTap(openMemory)
  const { label: monthEarnedLabel } = useMonthEarned()

  const openMonthStats = () => {
    requestOpenStatsMonth()
    setTab('/stats')
  }

  return (
    <div className={cn(className)}>
      {/* Top bar: single #app-logo for all breakpoints (enter/exit fly to this slot) */}
      <nav className="sticky top-0 z-40 flex items-center gap-1 border-b border-border bg-card px-4 py-2.5 transition-[background-color,border-color,color] duration-[280ms] ease-[var(--ease-out-soft)] md:px-6">
        <div className="mr-0 flex items-center gap-1.5 md:mr-8">
          <button
            type="button"
            id="app-logo"
            className={APP_LOGO_CLASS}
            onClick={onLogoTap}
            aria-label="NasTask"
          >
            NasTask
          </button>
          <SyncStatusIcon />
        </div>
        <div className="hidden md:flex items-center gap-1">
          {NAV_ITEMS.map(({ to, labelKey, icon: Icon }) => {
            const isActive = tab === to
            return (
              <button
                key={to}
                type="button"
                onClick={() => setTab(to as AppTab)}
                aria-label={t(labelKey)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors duration-200',
                  isActive
                    ? 'control-surface-static text-primary-soft'
                    : 'text-muted-foreground hover:bg-[hsl(var(--primary)/var(--a-wash))] hover:text-primary-soft',
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{t(labelKey)}</span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          className="ml-auto inline-flex max-w-[45%] cursor-pointer items-center justify-center rounded-lg px-2 py-1.5 text-sm font-bold tabular-nums tracking-tight text-primary-soft sm:text-base"
          aria-label={t('home.monthEarnedAria', { amount: monthEarnedLabel })}
          onClick={openMonthStats}
        >
          <span className="truncate">{monthEarnedLabel}</span>
        </button>
        <button
          type="button"
          className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-[hsl(var(--primary)/var(--a-wash))] hover:text-primary-soft"
          aria-label="1 новое сообщение"
          onClick={() => {
            window.dispatchEvent(new Event('open-postcard'))
          }}
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
            <path
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M6 16.5 4 20l3.8-1.2A8 8 0 1 0 6 16.5z"
            />
          </svg>
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none text-white">
            1
          </span>
        </button>
      </nav>

      <MobileDock />
    </div>
  )
}
