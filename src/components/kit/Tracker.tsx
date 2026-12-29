import { useId, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  HEALTH_META,
  HEALTH_ORDER,
  SIGNAL_META,
  STAGES,
  matchesFilter,
  plural,
  pointsText,
  threadPoints,
  type PulseComment,
  type PulseFilter,
  type PulseHealth,
  type PulseSignal,
  type PulseThread,
  type SignalKind,
  type TicketPulse,
} from '../../lib/pulse'
import { relTime } from '../../lib/format'
import { lift, readable, selectedStyle, tint } from '../../lib/tone'
import { COLLAPSE, PRESSABLE } from '../../lib/motion'
import { CheckIcon, ChevronIcon, CommentIcon, CopyIcon, LinkIcon } from '../common/Icons'

/** QA's lane colour (columns: QA muted grey-teal) — QA tickets are QA's work, so they wear QA's quiet hue. */
const QA_COLOR = '#6aa9a1'

export const FILTERS: ReadonlyArray<{ key: PulseFilter; label: string; color: string }> = [
  { key: 'all', label: 'All', color: '#64748b' },
  { key: 'attention', label: 'Needs attention', color: '#f59e0b' },
  { key: 'blocked', label: 'Blocked', color: '#fb3f5f' },
  { key: 'errors', label: 'Errors', color: '#dc2626' },
  { key: 'struggling', label: 'Struggling', color: '#d97706' },
  { key: 'review', label: 'Review', color: '#b05cff' },
  { key: 'flight', label: 'In flight', color: '#2f86ff' },
  { key: 'done', label: 'Done', color: '#2fcf6f' },
  { key: 'qa', label: 'QA tickets', color: QA_COLOR },
]

const STOPPED = '#fb3f5f'
const COMMENTS_SHOWN = 3
/** The order a collapsed card's summary chips are listed in. */
const KIND_ORDER: readonly SignalKind[] = ['blocker', 'error', 'struggle', 'question', 'review', 'progress']

/** The heading a thread group sits under: a health, or — for threads of QA tickets alone — QA's own group, last. */
const groupMeta = (rank: PulseHealth | null) => (rank ? HEALTH_META[rank] : { label: 'QA tickets — raised for QA', color: QA_COLOR })

/**
 * The Daily kit's Tracker tab. One card per row, full width, as tall as its content: nothing is cut. Tickets come in THREADS —
 * a ticket, then (indented under it) its sub-tasks, its QA ticket and the tickets it links to — so one update covers one
 * piece of work. Threads are grouped by how the owner's own work is doing (blocked first); QA tickets ride with the ticket
 * they test and never rank the list. A card opens to what is going on and its talking points, and closes to one line;
 * done tickets start closed.
 */
export function Tracker({
  threads,
  tickets,
  filter,
  onFilter,
  onOpen,
}: {
  threads: PulseThread[]
  tickets: TicketPulse[]
  filter: PulseFilter
  onFilter: (f: PulseFilter) => void
  onOpen: (key: string) => void
}) {
  const [copied, setCopied] = useState<string | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const isOpen = (p: TicketPulse) => open[p.key] ?? p.health !== 'done'
  const members = (th: PulseThread) => [th.lead, ...th.linked.map((l) => l.pulse)]
  const shown = threads.filter((th) => members(th).some((p) => matchesFilter(p, filter)))
  const ranks: Array<PulseHealth | null> = [...HEALTH_ORDER, null]
  const groups = ranks.map((r) => [r, shown.filter((th) => th.rank === r)] as const).filter(([, ths]) => ths.length > 0)
  const anyOpen = shown.flatMap(members).some(isOpen)
  const setAll = (value: boolean) => setOpen(Object.fromEntries(tickets.map((p) => [p.key, value])))

  const copy = async (p: TicketPulse, points: readonly string[]) => {
    try {
      await navigator.clipboard.writeText(pointsText(p, points))
      setCopied(p.key)
      window.setTimeout(() => setCopied((c) => (c === p.key ? null : c)), 1600)
    } catch {
      setCopied(null)
    }
  }
  const card = (p: TicketPulse, points: readonly string[], relation?: string) => (
    <TrackerCard
      key={p.key}
      p={p}
      points={points}
      relation={relation}
      open={isOpen(p)}
      onToggle={() => setOpen((o) => ({ ...o, [p.key]: !isOpen(p) }))}
      onOpen={onOpen}
      copied={copied === p.key}
      onCopy={() => void copy(p, points)}
    />
  )

  return (
    <div data-kit-tracker className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <div role="group" aria-label="Show tickets" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => {
            const n = tickets.filter((p) => matchesFilter(p, f.key)).length
            const on = f.key === filter
            return (
              <button
                key={f.key}
                aria-pressed={on}
                onClick={() => onFilter(f.key)}
                className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.6875rem] font-bold transition-colors"
                style={on ? { ...selectedStyle(f.color), borderColor: lift(f.color) } : { borderColor: 'var(--line)', color: 'var(--ink-soft)', background: 'var(--surface-solid)' }}
              >
                {f.label}
                <span className="tabular-nums opacity-70">{n}</span>
              </button>
            )
          })}
        </div>
        <button
          onClick={() => setAll(!anyOpen)}
          className="ml-auto rounded-full border border-[var(--line)] bg-[var(--surface-solid)] px-2.5 py-1 text-[0.6875rem] font-bold text-[var(--ink-soft)] transition-colors hover:text-[var(--ink)]"
        >
          {anyOpen ? 'Collapse all' : 'Expand all'}
        </button>
      </div>

      {groups.length === 0 && (
        <p className="rounded-2xl border border-dashed border-[var(--line)] px-4 py-6 text-center text-[0.8125rem] text-[var(--muted)]">No ticket matches this filter.</p>
      )}

      {groups.map(([rank, ths]) => {
        const g = groupMeta(rank)
        const n = ths.reduce((sum, th) => sum + 1 + th.linked.length, 0)
        return (
          <section key={rank ?? 'qa'} aria-label={`${g.label}: ${n}`}>
            <h3 className="mb-2 flex items-center gap-2 text-[0.6875rem] font-extrabold uppercase tracking-[0.1em]" style={{ color: readable(g.color) }}>
              <span className="h-2 w-2 rounded-full" style={{ background: lift(g.color) }} aria-hidden />
              {g.label}
              <span className="font-semibold tabular-nums text-[var(--muted)]">{n}</span>
            </h3>
            <div className="flex flex-col gap-3">
              {ths.map((th) =>
                th.linked.length === 0 ? (
                  card(th.lead, th.lead.points)
                ) : (
                  <div
                    key={th.id}
                    data-thread={th.id}
                    className="rounded-[1.25rem] border border-dashed p-2"
                    style={{ borderColor: tint(groupMeta(th.rank).color, 0.4), background: tint(groupMeta(th.rank).color, 0.03) }}
                  >
                    <p className="mb-2 flex items-center gap-1.5 px-1.5 pt-0.5 text-[0.65625rem] font-bold uppercase tracking-[0.08em] text-[var(--muted)]">
                      <LinkIcon size={9} />
                      Connected · {plural(th.linked.length + 1, 'ticket')}
                    </p>
                    <div className="flex flex-col gap-2">
                      {card(th.lead, threadPoints(th))}
                      {/* Connected tickets hang under their lead: indented, on a rail in the thread's colour. */}
                      <div className="ml-3 flex flex-col gap-2 border-l-2 pl-3 sm:ml-5 sm:pl-4" style={{ borderColor: tint(groupMeta(th.rank).color, 0.45) }}>
                        {th.linked.map((l) => card(l.pulse, l.pulse.points, l.relation))}
                      </div>
                    </div>
                  </div>
                ),
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function TrackerCard({
  p,
  points,
  relation,
  open,
  onToggle,
  onOpen,
  copied,
  onCopy,
}: {
  p: TicketPulse
  /** Its talking points — a thread's lead also speaks for the tickets connected to it. */
  points: readonly string[]
  /** How it connects to its thread's lead ("QA sub-task", "relates to"); absent on the lead. */
  relation?: string
  open: boolean
  onToggle: () => void
  onOpen: (key: string) => void
  copied: boolean
  onCopy: () => void
}) {
  const bodyId = useId()
  const h = HEALTH_META[p.health]
  // The status itself is the header's job; the rest are the card's list.
  const signals = p.signals.filter((s) => s.code !== 'blocked' && s.code !== 'hold' && s.code !== 'lane')
  const quoted = new Set(signals.filter((s) => s.source === 'comment').map((s) => s.when))
  const comments = p.comments.filter((c) => !quoted.has(c.when)).slice(0, COMMENTS_SHOWN)
  // A third column only pays when there is something to put in it.
  const threeUp = comments.length > 0
  const summary = KIND_ORDER.map((k) => [k, signals.filter((s) => s.kind === k).length] as const).filter(([, n]) => n > 0)

  return (
    <article
      data-pulse={p.key}
      data-open={open}
      className="min-w-0 rounded-2xl border bg-[var(--surface-solid)]"
      style={{ borderColor: tint(h.color, 0.3), boxShadow: `inset 3px 0 0 ${lift(h.color)}` }}
    >
      <div className="flex min-w-0 items-start gap-3 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <button onClick={() => onOpen(p.key)} className="font-mono text-[0.75rem] font-bold hover:underline" style={{ color: readable(STAGES[p.stage]?.color ?? '#64748b') }} title={`Open ${p.key}`}>
              {p.key}
            </button>
            {p.qa && (
              <span className="rounded px-1 text-[0.59375rem] font-extrabold uppercase tracking-[0.06em]" style={{ background: tint(QA_COLOR, 0.16), color: readable(QA_COLOR) }}>
                QA
              </span>
            )}
            {relation && <span className="text-[0.6875rem] font-semibold text-[var(--muted)]">{relation}</span>}
          </div>
          <button onClick={onToggle} aria-expanded={open} aria-controls={bodyId} className="mt-0.5 block w-full text-left text-[0.875rem] font-semibold leading-snug text-[var(--ink)]">
            {p.title}
          </button>
          <Journey p={p} />
          {!open && summary.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-1.5" aria-label="What is going on, in short">
              {summary.map(([k, n]) => (
                <span key={k} className="rounded-full px-2 py-0.5 text-[0.65625rem] font-bold" style={{ background: tint(SIGNAL_META[k].color, 0.1), color: readable(SIGNAL_META[k].color) }}>
                  {n} {SIGNAL_META[k].label.toLowerCase()}
                  {n === 1 ? '' : 's'}
                </span>
              ))}
            </p>
          )}
        </div>
        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-[0.625rem] font-extrabold uppercase tracking-[0.06em]"
          style={{ background: tint(h.color, 0.12), color: readable(h.color), boxShadow: `inset 0 0 0 1px ${tint(h.color, 0.4)}` }}
        >
          {h.label}
        </span>
        <button
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={`${open ? 'Collapse' : 'Expand'} ${p.key}`}
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[var(--line)] text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
        >
          <ChevronIcon size={10} className={`transition-transform duration-200 ease-out ${open ? 'rotate-90' : ''}`} />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={bodyId}
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={COLLAPSE}
            className="overflow-hidden"
          >
            {/* Narrow: one under the other. Wide: what is going on (and the comments) | the talking points.
                Very wide, with comments: what is going on | the comments | the talking points — the left
                column's wrapper turns into `display: contents`, so its two parts become grid columns. */}
            <div className="@container border-t px-4 pb-4 pt-3" style={{ borderColor: tint(h.color, 0.18) }}>
              <div
                data-columns={threeUp ? 3 : 2}
                className={`grid min-w-0 gap-x-8 gap-y-4 @[44rem]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] ${threeUp ? '@[70rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)]' : ''}`}
              >
                <div className={`flex min-w-0 flex-col gap-3 ${threeUp ? '@[70rem]:contents' : ''}`}>
                  <div className="flex min-w-0 flex-col gap-3">
                    <Heading>What is going on</Heading>
                    {signals.length > 0 ? (
                      <ul className="flex flex-col gap-1.5">
                        {signals.map((s, i) => (
                          <SignalRow key={`${s.code}-${i}`} s={s} />
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[0.75rem] text-[var(--muted)]">{p.health === 'done' ? 'Done — nothing open.' : 'Nothing in its way right now.'}</p>
                    )}
                    {p.journey.length > 1 && (
                      <p className="text-[0.6875rem] leading-relaxed text-[var(--muted)]">
                        <span className="font-bold text-[var(--ink-soft)]">History </span>
                        {p.journey.map((j) => `${j.when} ${j.label}`).join(' → ')}
                      </p>
                    )}
                  </div>
                  {comments.length > 0 && (
                    <div className="flex min-w-0 flex-col gap-1.5" data-kit-comments>
                      <Heading>Latest comments</Heading>
                      {comments.map((c, i) => (
                        <CommentQuote key={`${c.when}-${i}`} c={c} />
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex min-w-0 flex-col gap-2 rounded-xl bg-[var(--surface-2)] px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <Heading>Talking points</Heading>
                    <motion.button
                      {...PRESSABLE}
                      onClick={onCopy}
                      aria-label={`Copy the talking points for ${p.key}`}
                      title="Copy these points"
                      className="ml-auto inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--surface-solid)] px-2 text-[0.6875rem] font-bold text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
                    >
                      {copied ? <CheckIcon size={10} color={lift('#16a34a')} /> : <CopyIcon size={10} />}
                      {copied ? 'Copied' : 'Copy'}
                    </motion.button>
                  </div>
                  <ul className="flex list-disc flex-col gap-1 pl-4 text-[0.78125rem] leading-snug text-[var(--ink-soft)] marker:text-[var(--muted)]" data-points>
                    {points.map((x, i) => (
                      <li key={i} className="break-words">
                        {x}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </article>
  )
}

function Heading({ children }: { children: ReactNode }) {
  return <h4 className="text-[0.625rem] font-extrabold uppercase tracking-[0.1em] text-[var(--muted)]">{children}</h4>
}

/** Five segments, To Do → Done, filled to where the ticket is; a stopped ticket's segment turns rose. */
function Journey({ p }: { p: TicketPulse }) {
  const stopped = p.column === 'blocked' || p.column === 'hold'
  const facts = [
    p.inLaneDays !== null && p.health !== 'done' ? (p.inLaneDays ? `${plural(p.inLaneDays, 'working day')} here` : 'moved here today') : null,
    p.bounces ? `went back ${p.bounces === 1 ? 'once' : `${p.bounces}×`}` : null,
    p.carried ? `carried over ${plural(p.carried, 'sprint')}` : null,
  ].filter(Boolean) as string[]
  const here = stopped ? STOPPED : (STAGES[p.stage]?.color ?? '#64748b')
  return (
    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
      <div role="img" aria-label={`${p.lane} — step ${p.stage + 1} of ${STAGES.length}`} className="flex w-full max-w-[18rem] gap-1">
        {STAGES.map((s, i) => (
          <span
            key={s.column}
            className="h-1.5 flex-1 rounded-full"
            style={{ background: i < p.stage ? tint(s.color, 0.55) : i === p.stage ? lift(stopped ? STOPPED : s.color) : tint(s.color, 0.14) }}
          />
        ))}
      </div>
      <p className="flex flex-wrap items-center gap-x-1.5 text-[0.6875rem] text-[var(--muted)]">
        <span className="font-bold" style={{ color: readable(here) }}>
          {p.lane}
        </span>
        {facts.map((f) => (
          <span key={f}>· {f}</span>
        ))}
      </p>
    </div>
  )
}

function SignalRow({ s }: { s: PulseSignal }) {
  const m = SIGNAL_META[s.kind]
  const meta = [s.who, s.when ? relTime(s.when) : null].filter(Boolean).join(', ')
  return (
    <li className="flex min-w-0 items-baseline gap-2 text-[0.78125rem] leading-snug">
      <span className="w-[4.5rem] shrink-0 text-[0.59375rem] font-extrabold uppercase tracking-[0.08em]" style={{ color: readable(m.color) }}>
        {m.label}
      </span>
      <span className="min-w-0 flex-1 break-words text-[var(--ink-soft)]">
        {s.text}
        {meta && <span className="text-[var(--muted)]"> — {meta}</span>}
      </span>
    </li>
  )
}

function CommentQuote({ c }: { c: PulseComment }) {
  const tag = c.tag === 'note' ? null : SIGNAL_META[c.tag]
  return (
    <blockquote className="rounded-xl border border-[var(--line)] px-3 py-2 text-[0.75rem] leading-snug">
      <div className="mb-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-[0.65625rem] text-[var(--muted)]">
        <CommentIcon size={9} />
        <span className="font-bold text-[var(--ink-soft)]">{c.author ?? 'Someone'}</span>
        {c.when && <span>{relTime(c.when)}</span>}
        {tag && (
          <span className="ml-auto rounded-full px-1.5 text-[0.59375rem] font-extrabold uppercase tracking-[0.06em]" style={{ background: tint(tag.color, 0.12), color: readable(tag.color) }}>
            {tag.label}
          </span>
        )}
      </div>
      <p className="break-words text-[var(--ink-soft)]">{c.text}</p>
    </blockquote>
  )
}
