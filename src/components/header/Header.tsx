import { memo, type ReactNode } from 'react'
import { motion } from 'motion/react'
import type { JiraData } from '../../types'
import { currentSprint, fmtDate, fmtDateShort, freshness, sprintStatus } from '../../lib/format'
import { CalendarIcon, GearIcon, KeyIcon, KitIcon, QuestionIcon, RefreshIcon, SearchIcon, SunIcon, MoonIcon, TicketGlyph } from '../common/Icons'
import { guideUrl, type ArchiveScope } from '../../lib/runner'
import { ReportsMenu, type ReportsMenuProps } from './ReportsMenu'
import { ArchiveMenu } from './ArchiveMenu'
import { flushSync } from 'react-dom'
import { switchTheme } from '../../lib/themeTransition'
import { lift, onFill, readable, tint } from '../../lib/tone'
import { KIT_ALERT, KIT_LANES } from '../../lib/pulse'
import { FILL, HOVER_SCALE, LIFT, PRESS, PRESS_SCALE, PRESSABLE, PRESSED } from '../../lib/motion'
import { FLOW_GLOW, FLOW_GLYPH } from '../../lib/brand'

export type RunProgress = {
  done: number
  total: number
  pct: number
  current?: string | null
  phase?: string
}

/** Overall completion 0–100. Prefer the worker's measured, weighted progress. */
function displayPct(p: RunProgress | null | undefined): number {
  if (!p) return 0
  if (Number.isFinite(p.pct)) return p.pct
  return p.total > 0 ? (100 * p.done) / p.total : 0
}

/** True once we have a real ticket count to show as x/y. */
function hasCount(p: RunProgress | null | undefined): boolean {
  return !!(p && p.total > 0 && (p.phase === 'building' || p.phase === 'assembling'))
}

/**
 * A fixed-width button that doubles as its own progress bar. Idle: solid bright gradient with
 * a label. Busy: the same bright colour fills left→right (the unfilled part is dimmed/faded),
 * and the label is just `x/y · z%` — no word, so the width never has to change.
 */
function ProgressButton({
  busy,
  progress,
  onClick,
  disabled,
  ariaLabel,
  title,
  idleLabel,
  idleIcon,
}: {
  busy: boolean
  progress: RunProgress | null | undefined
  onClick: () => void
  disabled: boolean
  ariaLabel: string
  title: string
  idleLabel: string
  idleIcon: ReactNode
}) {
  const pctNum = busy ? Math.max(0, Math.min(100, displayPct(progress))) : 0
  const pct = Math.round(pctNum)
  const label = busy ? (hasCount(progress) ? `${progress!.done}/${progress!.total} · ${pct}%` : `${pct}%`) : idleLabel

  return (
    <>
    <motion.button
      whileHover={disabled ? undefined : LIFT}
      whileTap={disabled ? undefined : PRESSED}
      transition={PRESS}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-busy={busy || undefined}
      title={
        busy && progress?.current
          ? `${title}\nNow: ${progress.current}${progress.total ? ` (${progress.done}/${progress.total})` : ''}`
          : title
      }
      // Fixed width so the label swapping (idle text ↔ x/y · %) never resizes the button — in rem (168px at the default
      // text size), so a larger browser text size widens it instead of clipping "128/128 · 100%".
      // .jb-flow-btn (styles/index.css): the flow fill, its glow and the hover cross-fade; the lift comes from whileHover.
      className="jb-flow-btn relative inline-flex h-9 w-[10.5rem] shrink-0 items-center justify-center gap-1.5 overflow-hidden rounded-xl px-3 text-[0.8125rem] font-bold"
      style={{ opacity: disabled && !busy ? 0.6 : 1 }}
    >
      {/* Dimming scrim over the UNFILLED (right) portion — recedes as pct grows, so the deep bright colour "fills
          in" from the left. scaleX instead of animating `left`: the fill updates on every progress tick, during a fetch, and a
          width change re-lays-out the button each frame. Anchored right, so it shrinks off the filled part. */}
      {busy && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 z-0 w-full origin-right"
          initial={false}
          animate={{ transform: `scaleX(${1 - pct / 100})` }}
          transition={FILL}
          style={{ background: 'rgba(0,0,0,0.34)' }}
        />
      )}
      {/* Bright leading edge at the fill boundary for a crisp "wet paint" look. The bar rides the left edge of a
          full-width layer, so translateX's percentage is the button's width and the edge tracks the fill. */}
      {busy && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-0 z-[1]"
          initial={false}
          animate={{ transform: `translateX(calc(${pct}% - 1.5px))` }}
          transition={FILL}
        >
          <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: 'rgba(255,255,255,0.85)', boxShadow: '0 0 8px rgba(255,255,255,0.6)' }} />
        </motion.span>
      )}
      {/* Shimmer while we don't yet have a ticket count (early phases). A quarter-width band: -100% to 400% of its
          own width runs it from just off the left edge to just off the right. */}
      {busy && !hasCount(progress) && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 z-[1] w-1/4"
          animate={{ transform: ['translateX(-100%)', 'translateX(400%)'] }}
          transition={{ repeat: Infinity, duration: 1.1, ease: 'linear' }}
          style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)' }}
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-1.5" style={{ textShadow: '0 1px 2px rgba(0,0,0,0.35)' }}>
        <motion.span
          className="inline-flex"
          animate={busy ? { transform: ['rotate(0deg)', 'rotate(360deg)'] } : { transform: 'rotate(0deg)' }}
          transition={busy ? { repeat: Infinity, duration: 0.8, ease: 'linear' } : PRESS}
        >
          {busy ? <RefreshIcon size={15} color="#fff" /> : idleIcon}
        </motion.span>
        <span className="tabular-nums">{label}</span>
      </span>
    </motion.button>
    <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {busy ? label : ''}
    </span>
    </>
  )
}

export const Header = memo(function Header({
  data,
  now,
  query,
  setQuery,
  dark,
  toggleTheme,
  refreshing,
  archiveRefreshing,
  archiveParallel,
  runProgress,
  served,
  onRefresh,
  shortcuts = true,
  onArchiveRefresh,
  onStopArchive,
  reports,
  onOpenSettings,
  onOpenDailyKit,
  kitAttention = 0,
  onOpenKeys,
  keysMissing = false,
  keysBadge = null,
}: {
  data: JiraData
  now: number
  query: string
  setQuery: (v: string) => void
  dark: boolean
  toggleTheme: () => void
  refreshing: boolean
  archiveRefreshing: boolean
  archiveParallel: number
  /** Live done/total from the running fetch — fills the active button. */
  runProgress?: RunProgress | null
  served: boolean
  onRefresh: () => void
  /** When off, / and r do nothing and their hints stay off the controls. */
  shortcuts?: boolean
  onArchiveRefresh: (target: ArchiveScope) => void
  onStopArchive: () => void
  /** Bulk PR Readiness Report controls — grouped so the header keeps one prop, not five. */
  reports?: ReportsMenuProps
  onOpenSettings?: () => void
  /** Open the Daily kit (ticket tracker, stand-up, review prep, sprint demo, release notes). Absent = the feature is off. */
  onOpenDailyKit?: () => void
  /** Tickets that are blocked or have something failing — the Daily kit chip's badge. 0 or absent = no badge. */
  kitAttention?: number
  /** Served only — opens the API keys dialog. */
  onOpenKeys?: () => void
  /** A required key is missing: the key button carries an amber dot. */
  keysMissing?: boolean
  /** Services with saved keys whose latest real call failed: red dot (key rejected) beats orange (needs attention) beats the amber "missing" dot. */
  keysBadge?: { color: string; label: string } | null
}) {
  const fr = freshness(data.generatedAt, now)
  const name = data.user?.name?.split(',')[1]?.trim() || data.user?.name || 'you'
  // Headline sprint: the active one on the board's tickets (else the next future one).
  const sprint = currentSprint(data.tickets)
  const sp = sprint ? sprintStatus(sprint, now) : null
  const dailyProgress = refreshing ? runProgress : null
  const archiveProgress = archiveRefreshing ? runProgress : null

  return (
    <header className="sticky top-2 z-30 mb-4 mt-2 rounded-2xl border border-[var(--line)] bg-[var(--bg)]/80 px-4 py-3 backdrop-blur-xl md:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2.5">
          <motion.span
            initial={{ rotate: -12, scale: 0.8, opacity: 0 }}
            animate={{ rotate: 0, scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 18 }}
            className="grid h-9 w-9 place-items-center rounded-xl"
            style={{ background: FLOW_GLYPH, boxShadow: FLOW_GLOW }}
          >
            <TicketGlyph size={20} />
          </motion.span>
          <div className="leading-tight">
            <h1 className="text-[1.0625rem] font-extrabold tracking-tight text-[var(--ink)]">
              My Jira Board
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.71875rem] text-[var(--muted)]">
              <span>{name}</span>
              <span
                className="inline-flex items-center gap-1.5 rounded-full border px-2 py-[2px]"
                style={{ borderColor: tint(fr.color, 0.45), background: tint(fr.color, 0.1) }}
                title={
                  data.generatedAt
                    ? `The board reflects JIRA as of ${fr.full} (the last intern run). It is ${fr.label} relative to now.`
                    : 'The intern has not produced a dump yet.'
                }
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: fr.color }} />
                {data.generatedAt ? (
                  <>
                    <span className="text-[var(--ink-soft)]">last run {fr.full}</span>
                    <b style={{ color: readable(fr.color) }}>· {fr.label}</b>
                  </>
                ) : (
                  <b style={{ color: readable(fr.color) }}>no intern run yet</b>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
          {/* Current sprint — compact two-line block: name + workdays left, dates + progress. */}
          {sprint && sp && (
            <div
              className="hidden shrink-0 flex-col gap-0.5 rounded-xl border px-2.5 py-1 leading-tight md:flex"
              style={{ borderColor: tint(sp.color, 0.4), background: tint(sp.color, 0.08) }}
              title={
                (sprint.start && sprint.end
                  ? `Sprint ${sprint.name}: ${fmtDate(sprint.start)} → ${fmtDate(sprint.end)}`
                  : `Sprint ${sprint.name}`) + ` — ${sp.label} (working days, Mon–Fri)`
              }
            >
              <span className="flex items-center gap-1.5 text-[0.65625rem] font-bold text-[var(--ink-soft)]">
                <CalendarIcon size={10} color={lift(sp.color)} />
                {/* The pill sizes to the NAME — sprint names vary in length ("Team Sprint 13.2"
                    alone needs ~118px, so the old 110px cap clipped every one of them). 280px is a
                    backstop against a pathological name squeezing the search box, not a budget. */}
                <span className="max-w-[280px] shrink-0 truncate whitespace-nowrap">{sprint.name}</span>
                <b className="ml-auto shrink-0 whitespace-nowrap pl-1" style={{ color: readable(sp.color) }}>
                  {sp.label}
                </b>
              </span>
              <span className="flex items-center gap-1.5 text-[0.625rem] text-[var(--muted)]">
                {sprint.start && sprint.end ? (
                  <span className="whitespace-nowrap tabular-nums">{fmtDateShort(sprint.start)} → {fmtDateShort(sprint.end)}</span>
                ) : (
                  <span>{sprint.state || 'sprint'}</span>
                )}
                {sp.pct != null && (
                  <span className="relative h-1 min-w-8 flex-1 overflow-hidden rounded-full" style={{ background: tint(sp.color, 0.18) }}>
                    <span
                      className="absolute inset-0 origin-left rounded-full"
                      style={{ transform: `scaleX(${sp.pct})`, background: `linear-gradient(90deg, ${tint(sp.color, 0.55)}, ${sp.color})` }}
                    />
                  </span>
                )}
              </span>
            </div>
          )}

          <label htmlFor="jb-search" className="jb-search flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface-solid)] px-3 py-1.5 card-shadow focus-within:border-[var(--muted)]">
            <span className="sr-only">Search tickets</span>
            <span className="text-[var(--muted)]">
              <SearchIcon size={14} />
            </span>
            <input
              id="jb-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              type="search"
              placeholder={shortcuts ? 'Search anything…  ( / )' : 'Search anything…'}
              className="w-36 bg-transparent text-[0.8125rem] text-[var(--ink)] outline-none placeholder:text-[var(--muted)] md:w-60"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="text-[var(--muted)] hover:text-[var(--ink)]" aria-label="Clear search">
                <span aria-hidden>✕</span>
              </button>
            )}
          </label>

          <ProgressButton
            busy={refreshing}
            progress={dailyProgress}
            onClick={onRefresh}
            disabled={refreshing || archiveRefreshing}
            ariaLabel={served ? 'Refresh the board (active tickets only)' : 'Reload latest data'}
            title={
              served
                ? `QUICK refresh — re-fetches only your ACTIVE tickets (seconds). Shipped is not touched.${shortcuts ? '  (r)' : ''}`
                : `Reload the latest data dump from disk${shortcuts ? '  (r)' : ''}`
            }
            idleLabel={served ? 'Refresh board' : 'Reload'}
            idleIcon={<RefreshIcon size={15} color="#fff" />}
          />

          {served && (
            <ArchiveMenu
              served={served}
              busy={archiveRefreshing}
              blocked={refreshing}
              done={archiveProgress?.done ?? 0}
              total={archiveProgress?.total ?? 0}
              pct={archiveRefreshing ? Math.round(displayPct(archiveProgress)) : 0}
              parallel={archiveParallel}
              phase={archiveProgress?.phase}
              onRun={onArchiveRefresh}
              onStop={onStopArchive}
            />
          )}

          {onOpenDailyKit && (
            <motion.button
              {...PRESSABLE}
              onClick={onOpenDailyKit}
              aria-label={`Daily kit — ticket tracker, stand-up, review prep, sprint demo, release notes${kitAttention > 0 ? ` · ${kitAttention} ${kitAttention === 1 ? 'ticket needs' : 'tickets need'} attention` : ''}`}
              title={`Daily kit — where every ticket stands, what is in its way, and your updates ready to say or paste${kitAttention > 0 ? ` · ${kitAttention} blocked or failing` : ''}`}
              className="jb-raise jb-kit-chip relative inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[0.75rem] font-bold card-shadow"
              style={{ ['--hue' as string]: KIT_LANES[1] }}
            >
              <KitIcon size={15} colors={[lift(KIT_LANES[0]), lift(KIT_LANES[1]), lift(KIT_LANES[2])]} />
              <span className="hidden lg:inline">Daily kit</span>
              {kitAttention > 0 && (
                <span
                  aria-hidden
                  className="absolute -right-1.5 -top-1.5 grid h-[1.125rem] min-w-[1.125rem] place-items-center rounded-full border-2 border-[var(--bg)] px-1 text-[0.625rem] font-black leading-none tabular-nums"
                  style={{ background: KIT_ALERT, color: onFill(KIT_ALERT) }}
                >
                  {kitAttention > 99 ? '99+' : kitAttention}
                </span>
              )}
            </motion.button>
          )}

          {reports && <ReportsMenu {...reports} />}

          {onOpenKeys && (
            <motion.button
              {...PRESSABLE}
              onClick={onOpenKeys}
              aria-label={keysBadge ? `API keys — ${keysBadge.label}` : keysMissing ? 'API keys — a required key is missing' : 'API keys'}
              title={
                keysBadge
                  ? `API keys — ${keysBadge.label}`
                  : keysMissing
                    ? 'API keys — add your Jira token so the board can fetch'
                    : 'API keys — Jira, Bitbucket, Cloud AI…'
              }
              className="jb-raise jb-hue relative grid h-9 w-9 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface-solid)] text-[var(--ink-soft)] card-shadow hover:border-[var(--muted)] hover:text-[var(--ink)]"
              style={{ ['--hue' as string]: '#f97316' }}
            >
              <KeyIcon size={16} />
              {(keysBadge || keysMissing) && (
                <span
                  aria-hidden
                  className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--bg)]"
                  style={{ background: keysBadge?.color ?? '#f59e0b' }}
                />
              )}
            </motion.button>
          )}

          {onOpenSettings && (
            <motion.button
              {...PRESSABLE}
              onClick={onOpenSettings}
              aria-label="Preferences"
              title="Preferences — appearance, features, AI usage"
              className="jb-raise jb-hue grid h-9 w-9 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface-solid)] text-[var(--ink-soft)] card-shadow hover:border-[var(--muted)] hover:text-[var(--ink)]"
              style={{ ['--hue' as string]: '#14b8a6' }}
            >
              <GearIcon size={16} />
            </motion.button>
          )}

          {/* Help — opens the Setup & Deployment guide. An <a>, not a fetch/route, so it still works
              when the server is down (file:// falls back to the sibling help/ folder). */}
          <motion.a
            {...PRESSABLE}
            href={guideUrl()}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Setup and deployment guide"
            title="Setup & deployment guide — requirements, install steps for Windows/macOS/Linux, git & Docker commands, troubleshooting"
            className="jb-raise jb-hue grid h-9 w-9 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface-solid)] text-[var(--ink-soft)] card-shadow hover:border-[var(--muted)] hover:text-[var(--ink)]"
            style={{ ['--hue' as string]: '#0ea5e9' }}
          >
            <QuestionIcon size={16} />
          </motion.a>

          <motion.button
            whileHover={{ scale: HOVER_SCALE, rotate: dark ? -8 : 8 }}
            whileTap={{ scale: PRESS_SCALE, rotate: -15 }}
            transition={PRESS}
            onClick={(e) => {
              // The reveal snapshots the page before and after `apply`, so the theme must change synchronously in it:
              // flushSync renders the new setting, and the class is set right here too (applySettings repeats it).
              const toDark = !dark
              switchTheme(e.currentTarget, toDark, () => {
                flushSync(toggleTheme)
                document.documentElement.classList.toggle('dark', toDark)
              })
            }}
            aria-label="Toggle theme"
            aria-pressed={dark}
            className="jb-raise jb-hue grid h-9 w-9 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface-solid)] card-shadow hover:border-[var(--muted)]"
            style={{ ['--hue' as string]: dark ? '#6366f1' : '#f59e0b' }}
          >
            {dark ? <MoonIcon size={16} /> : <SunIcon size={16} />}
          </motion.button>
        </div>
      </div>
    </header>
  )
})
