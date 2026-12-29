import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { JiraData } from '../../types'
import { DIGEST_KINDS, buildDigest, digestText, factsForAi, ymd, type Digest, type DigestKind, type ReleasePeriod } from '../../lib/digest'
import { KIT_LANES, buildPulse, type PulseCounts, type PulseFilter } from '../../lib/pulse'
import type { TicketLookup } from '../../lib/moveRules'
import { getDigests, requestDigest, type DigestResult } from '../../lib/runner'
import { currentSprint, relTime, sprintStatus } from '../../lib/format'
import { lift, readable, selectedStyle, tint } from '../../lib/tone'
import { COLLAPSE, DIALOG, PRESSABLE, SCRIM } from '../../lib/motion'
import { useDialogFocus } from '../../hooks/useDialogFocus'
import { SafeHtml } from '../common/ui'
import { CheckIcon, CopyIcon, KitIcon, SparkleIcon } from '../common/Icons'
import { Tracker } from './Tracker'
import { KitSections } from './KitSections'

const AI = '#a855f7'
const PERIODS: ReadonlyArray<{ key: ReleasePeriod; label: string }> = [
  { key: 'sprint', label: 'This sprint' },
  { key: '14d', label: '14 days' },
  { key: '30d', label: '30 days' },
]
/** The pulse strip: the board's state in six numbers, each a shortcut to the tracker filtered to it. */
const TILES: ReadonlyArray<{ key: keyof PulseCounts; label: string; color: string; filter: PulseFilter; hint: string }> = [
  { key: 'inFlight', label: 'In flight', color: '#2f86ff', filter: 'flight', hint: 'In Progress, In Review or QA' },
  { key: 'blocked', label: 'Blocked', color: '#fb3f5f', filter: 'blocked', hint: 'Blocked or on hold, waiting on an open blocker link, or the newest comment says it is stuck' },
  { key: 'errors', label: 'Errors', color: '#dc2626', filter: 'errors', hint: 'A failing build, a Dynatrace failure, an open Checkmarx finding, or a comment reporting an error' },
  { key: 'struggling', label: 'Struggling', color: '#d97706', filter: 'struggling', hint: 'Went back a lane, sat in one too long, carried over a sprint, or went quiet' },
  { key: 'review', label: 'Reviews', color: '#b05cff', filter: 'review', hint: 'Pull requests waiting on approvals, open comments or requested changes' },
  { key: 'done', label: 'Done', color: '#2fcf6f', filter: 'done', hint: 'In the Done lane on the board' },
]
const POLL_MS = 3000
const POLL_LIMIT_MS = 4 * 60_000

/**
 * The Daily kit — where every ticket stands and the meetings around the work (tracker, stand-up, review prep, sprint demo,
 * release notes), built from the board's own data. The plain kit (lib/digest.ts, lib/pulse.ts) shows at once and works
 * everywhere; "Write with AI" sends the same facts to the AI intern, whose write-up replaces it (a cross-fade) and can be
 * copied straight into Teams, email or Confluence.
 */
export function DailyKit({
  open,
  onClose,
  data,
  lookup,
  requiredApprovals,
  onOpen,
  pauseEsc,
  ai,
}: {
  open: boolean
  onClose: () => void
  data: JiraData
  lookup?: TicketLookup
  requiredApprovals: number
  onOpen: (key: string) => void
  /** A ticket drawer is layered on top: Esc closes only that. */
  pauseEsc?: boolean
  /** Whether "Write with AI" can run — and, when it cannot, why (shown instead of the button's action). */
  ai: { available: boolean; reason?: string }
}) {
  const [kind, setKind] = useState<DigestKind>('tracker')
  const [filter, setFilter] = useState<PulseFilter>('all')
  const [period, setPeriod] = useState<ReleasePeriod>('sprint')
  const [view, setView] = useState<'ai' | 'facts'>('ai')
  const [results, setResults] = useState<Record<string, DigestResult>>({})
  const [note, setNote] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [pollSince, setPollSince] = useState<number | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const pauseRef = useRef(false)
  pauseRef.current = !!pauseEsc
  useDialogFocus(open, panelRef)

  const pulse = useMemo(() => buildPulse(data, { requiredApprovals }), [data, requiredApprovals])
  const digest: Digest = useMemo(() => buildDigest(kind, data, { requiredApprovals, period, lookup }), [kind, data, requiredApprovals, period, lookup])
  const meta = DIGEST_KINDS.find((k) => k.key === kind)!
  const result = results[kind]
  const pending = result?.state === 'queued' || result?.state === 'running'
  const hasAi = !!result?.html
  const showing = hasAi && view === 'ai' ? 'ai' : 'facts'
  // The owner's own work only: a QA ticket raised for QA never makes the kit say "needs attention".
  const attention = pulse.tickets.filter((p) => p.counted && (p.health === 'blocked' || p.health === 'at-risk')).length

  // Esc closes the kit unless a ticket drawer sits on top of it.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pauseRef.current) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // The last AI write-ups, when the kit opens.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    void getDigests().then((d) => {
      if (!cancelled && d) setResults(d)
    })
    return () => {
      cancelled = true
    }
  }, [open])

  // While a write-up is queued or running: ask again every few seconds, for a few minutes at most.
  useEffect(() => {
    if (!open || pollSince === null) return
    const id = window.setInterval(() => {
      void getDigests().then((d) => {
        if (d) setResults(d)
        const busy = d && Object.values(d).some((r) => r.state === 'queued' || r.state === 'running')
        if (!busy || Date.now() - pollSince > POLL_LIMIT_MS) setPollSince(null)
      })
    }, POLL_MS)
    return () => window.clearInterval(id)
  }, [open, pollSince])

  const selectKind = (k: DigestKind) => {
    setKind(k)
    setNote(null)
    setCopied(false)
    setView('ai')
  }

  /** A pulse tile: the tracker, filtered to what the tile counts — shown from the board, not an older AI write-up. */
  const showTracker = (f: PulseFilter) => {
    selectKind('tracker')
    setFilter(f)
    setView('facts')
  }

  const writeWithAi = async () => {
    setNote(null)
    if (!ai.available) {
      setNote(ai.reason ?? 'The AI is not available.')
      return
    }
    setResults((r) => ({ ...r, [kind]: { ...r[kind], state: 'queued' } }))
    const res = await requestDigest(kind, factsForAi(digest.facts))
    if (!res.ok) {
      setResults((r) => ({ ...r, [kind]: { ...r[kind], state: 'failed', error: res.error } }))
      setNote(res.error ?? 'The AI intern did not take the request.')
      return
    }
    setView('ai')
    setPollSince(Date.now())
  }

  const copy = async () => {
    const text = showing === 'ai' ? htmlToText(result?.html ?? '') : digestText(digest)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setNote('The browser did not allow copying — select the text and copy it instead.')
    }
  }

  const stale = hasAi && result?.factsDate && result.factsDate !== ymd(Date.now())
  const aiLabel = pending ? (result?.state === 'running' ? 'Writing…' : 'Queued…') : hasAi ? 'Write again with AI' : 'Write with AI'
  const sprint = currentSprint(data.tickets ?? [])
  const sprintNow = sprint ? sprintStatus(sprint, Date.now()) : null
  const today = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
  const tabCount = (k: DigestKind) => (k === 'tracker' ? attention : k === kind ? digest.sections.reduce((n, s) => n + s.items.length, 0) : null)

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[45] flex justify-center overflow-hidden p-2 sm:p-5">
          <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-sm" {...SCRIM} onClick={onClose} />
          <motion.div
            {...DIALOG}
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Daily kit"
            className="jb-dialog-panel relative flex max-h-full w-full max-w-[92rem] lg:w-[88vw] flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--bg)] shadow-2xl"
          >
            <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${KIT_LANES.join(', ')})` }} aria-hidden />

            {/* header: who and when, then the board in six numbers */}
            <div className="shrink-0 border-b border-[var(--line)] px-6 pb-4 pt-5" style={{ background: `radial-gradient(120% 140% at 0% 0%, ${tint(meta.color, 0.14)}, transparent 70%)` }}>
              <div className="flex items-start gap-3.5">
                <span className="jb-kit-chip grid h-11 w-11 shrink-0 place-items-center rounded-2xl" aria-hidden>
                  <KitIcon size={20} colors={[lift(KIT_LANES[0]), lift(KIT_LANES[1]), lift(KIT_LANES[2])]} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[1.375rem] font-black leading-none tracking-tight text-[var(--ink)]">Daily kit</h2>
                  <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.75rem] font-medium text-[var(--muted)]">
                    <span className="font-bold text-[var(--ink-soft)]">{today}</span>
                    {sprint && (
                      <>
                        <span aria-hidden>·</span>
                        <span className="truncate">{sprint.name}</span>
                        {sprintNow && (
                          <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: readable(sprintNow.color) }}>
                            {sprintNow.pct !== null && (
                              <span className="relative h-1 w-14 overflow-hidden rounded-full" style={{ background: tint(sprintNow.color, 0.18) }} aria-hidden>
                                <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.round(sprintNow.pct * 100)}%`, background: lift(sprintNow.color) }} />
                              </span>
                            )}
                            {sprintNow.label}
                          </span>
                        )}
                      </>
                    )}
                  </p>
                </div>
                <button
                  onClick={onClose}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface-solid)] text-[0.9375rem] text-[var(--muted)] transition-colors hover:border-[var(--muted)] hover:text-[var(--ink)]"
                  aria-label="Close the Daily kit"
                >
                  ✕
                </button>
              </div>

              <div role="group" aria-label="The board right now" className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6" data-kit-pulse>
                {TILES.map((tile) => {
                  const n = pulse.counts[tile.key]
                  const on = kind === 'tracker' && filter === tile.filter
                  return (
                    <motion.button
                      {...PRESSABLE}
                      key={tile.key}
                      aria-pressed={on}
                      onClick={() => showTracker(on ? 'all' : tile.filter)}
                      title={`${tile.label}: ${tile.hint}`}
                      className="flex min-w-0 flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors"
                      style={{ borderColor: on ? lift(tile.color) : tint(tile.color, n ? 0.35 : 0.14), background: tint(tile.color, on ? 0.15 : n ? 0.07 : 0.025) }}
                    >
                      <span className="text-[1.375rem] font-black leading-none tabular-nums" style={{ color: n ? readable(tile.color) : 'var(--muted)' }}>
                        {n}
                      </span>
                      <span className="mt-1 max-w-full truncate text-[0.6875rem] font-bold text-[var(--ink-soft)]">{tile.label}</span>
                    </motion.button>
                  )
                })}
              </div>
            </div>

            {/* tabs */}
            <div role="tablist" aria-label="Kit" className="flex shrink-0 gap-1 overflow-x-auto border-b border-[var(--line)] px-6 py-2">
              {DIGEST_KINDS.map((k) => {
                const on = k.key === kind
                const r = results[k.key]
                const n = tabCount(k.key)
                return (
                  <button
                    key={k.key}
                    role="tab"
                    aria-selected={on}
                    onClick={() => selectKind(k.key)}
                    title={k.hint}
                    className="flex min-w-0 shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[0.78125rem] font-bold transition-colors"
                    style={on ? { ...selectedStyle(k.color), borderColor: lift(k.color) } : { borderColor: 'transparent', color: 'var(--ink-soft)' }}
                  >
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: lift(k.color) }} aria-hidden />
                    <span className="truncate">{k.label}</span>
                    {n !== null && n > 0 && (
                      <span
                        className="rounded-full px-1.5 text-[0.625rem] font-black tabular-nums"
                        style={k.key === 'tracker' ? { background: tint('#e11d48', 0.14), color: readable('#e11d48') } : { background: tint(k.color, 0.14), color: readable(k.color) }}
                        aria-label={k.key === 'tracker' ? `${n} need attention` : `${n} items`}
                      >
                        {n}
                      </span>
                    )}
                    {r?.html && <SparkleIcon size={11} color={lift(AI)} />}
                  </button>
                )
              })}
            </div>

            {/* toolbar */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--line)] px-6 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.8125rem] font-bold" style={{ color: readable(meta.color) }}>
                  {digest.title}
                </p>
                <p className="truncate text-[0.71875rem] text-[var(--muted)]">{digest.subtitle}</p>
              </div>
              {kind === 'release' && (
                <div role="group" aria-label="Period" className="flex items-center gap-1">
                  {PERIODS.map((p) => (
                    <button
                      key={p.key}
                      aria-pressed={period === p.key}
                      onClick={() => setPeriod(p.key)}
                      className="rounded-full border px-2.5 py-1 text-[0.6875rem] font-bold transition-colors"
                      style={period === p.key ? { ...selectedStyle(meta.color), borderColor: lift(meta.color) } : { borderColor: 'var(--line)', color: 'var(--muted)', background: 'var(--surface-solid)' }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
              {hasAi && (
                <div role="group" aria-label="Show" className="flex items-center gap-1">
                  {(['ai', 'facts'] as const).map((v) => (
                    <button
                      key={v}
                      aria-pressed={showing === v}
                      onClick={() => setView(v)}
                      className="rounded-full border px-2.5 py-1 text-[0.6875rem] font-bold transition-colors"
                      style={showing === v ? { ...selectedStyle(AI), borderColor: lift(AI) } : { borderColor: 'var(--line)', color: 'var(--muted)', background: 'var(--surface-solid)' }}
                    >
                      {v === 'ai' ? 'AI write-up' : 'From the board'}
                    </button>
                  ))}
                </div>
              )}
              <motion.button
                {...PRESSABLE}
                onClick={copy}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[0.75rem] font-bold"
                style={{ borderColor: tint('#0ea5e9', 0.45), background: tint('#0ea5e9', 0.07), color: lift('#0284c7') }}
                title={kind === 'tracker' ? 'Copy every ticket’s line, grouped by how it is doing' : 'Copy this kit as plain text'}
                aria-live="polite"
              >
                {copied ? <CheckIcon size={13} color="currentColor" /> : <CopyIcon size={13} color="currentColor" />}
                {copied ? 'Copied' : 'Copy'}
              </motion.button>
              <motion.button
                {...PRESSABLE}
                onClick={writeWithAi}
                disabled={pending}
                aria-disabled={!ai.available || pending}
                title={ai.available ? 'Send these facts to the AI intern for a written version (uses the model chosen in Preferences)' : ai.reason}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[0.75rem] font-bold ${ai.available ? 'jb-flow-btn' : 'border border-[var(--line)] bg-[var(--surface-solid)] text-[var(--muted)]'}`}
                aria-busy={pending || undefined}
              >
                {pending ? <span className="animate-spin h-3 w-3 rounded-full border-2 border-current border-t-transparent" aria-hidden /> : <SparkleIcon size={13} color="currentColor" />}
                {aiLabel}
              </motion.button>
            </div>

            {(note || result?.state === 'failed' || stale) && (
              <p className="shrink-0 border-b border-[var(--line)] px-6 py-2 text-[0.71875rem]" style={{ color: readable(result?.state === 'failed' || note ? '#d97706' : '#64748b') }} role="status">
                {note ?? (result?.state === 'failed' ? `The AI could not write this one: ${result.error ?? 'unknown error'}` : `This write-up is from ${result?.factsDate}'s board — write again for today.`)}
              </p>
            )}

            {/* body */}
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
              {showing === 'ai' ? (
                /* A card the width of the panel, like the board's sections — never a narrow column floating in the
                   middle. On a wide card the text flows in two columns, so the lines stay a readable length. */
                <motion.div
                  key={result?.generatedAt ?? 'ai'}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={COLLAPSE}
                  data-kit-ai
                  className="@container flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-[var(--surface-solid)]"
                  style={{ borderColor: tint(AI, 0.3) }}
                >
                  <div
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-4 py-2.5 text-[0.6875rem] font-extrabold uppercase tracking-[0.1em]"
                    style={{ color: lift(AI), borderColor: tint(AI, 0.2), background: tint(AI, 0.06) }}
                  >
                    <SparkleIcon size={12} color="currentColor" />
                    AI write-up · {meta.label}
                    <span className="ml-auto font-semibold normal-case tracking-normal text-[var(--muted)]">
                      {result?.generatedAt ? `${relTime(result.generatedAt)}` : ''}
                      {result?.generator ? ` · ${result.generator}` : ''}
                    </span>
                  </div>
                  <SafeHtml
                    html={result?.html ?? ''}
                    className="px-5 py-4 text-[0.875rem] leading-relaxed text-[var(--ink-soft)] @[56rem]:columns-2 @[56rem]:gap-x-12 [&>*]:break-inside-avoid [&_h3]:break-after-avoid [&_h4]:break-after-avoid"
                  />
                </motion.div>
              ) : kind === 'tracker' ? (
                <Tracker threads={pulse.threads} tickets={pulse.tickets} filter={filter} onFilter={setFilter} onOpen={onOpen} />
              ) : (
                <KitSections digest={digest} color={meta.color} onOpen={onOpen} />
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

/** The AI's HTML as text for the clipboard: paragraphs and list items on their own lines, bullets as "- ". */
export function htmlToText(html: string): string {
  return html
    .slice(0, 200_000)
    .replace(/<\s*li[^>]{0,1000}>/gi, '\n- ')
    .replace(/<\s*\/\s*(p|ul|ol)\s*>/gi, '\n')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<[^>]{0,1000}>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .concat('\n')
}
