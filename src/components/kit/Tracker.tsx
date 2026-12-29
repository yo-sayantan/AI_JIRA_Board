import { useState } from 'react'
import { motion } from 'motion/react'
import {
  HEALTH_META,
  HEALTH_ORDER,
  SIGNAL_META,
  STAGES,
  matchesFilter,
  plural,
  type PulseComment,
  type PulseFilter,
  type PulseHealth,
  type PulseSignal,
  type PulseThread,
  type TicketPulse,
} from '../../lib/pulse'
import { relTime } from '../../lib/format'
import { lift, readable, selectedStyle, tint } from '../../lib/tone'
import { PRESSABLE } from '../../lib/motion'
import { CheckIcon, CommentIcon, CopyIcon, LinkIcon } from '../common/Icons'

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

const SIGNALS_SHOWN = 4
const STOPPED = '#fb3f5f'

/** The heading a thread group sits under: a health, or — for threads of QA tickets alone — QA's own group, last. */
const groupMeta = (rank: PulseHealth | null) => (rank ? HEALTH_META[rank] : { label: 'QA tickets — raised for QA', color: QA_COLOR })

/**
 * The Daily kit's Tracker tab. Tickets come in THREADS — a ticket with its sub-tasks, its QA ticket and the tickets it links
 * to, side by side — so one update covers one piece of work. Threads are grouped by how the owner's own work is doing
 * (blocked first); QA tickets ride with the ticket they test and never rank the list. Each card answers the three questions
 * an update needs — where is it, how long has it been there, what is in its way — and ends in a line to say.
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
  const members = (th: PulseThread) => [th.lead, ...th.linked.map((l) => l.pulse)]
  const shown = threads.filter((th) => members(th).some((p) => matchesFilter(p, filter)))
  const ranks: Array<PulseHealth | null> = [...HEALTH_ORDER, null]
  const groups = ranks.map((r) => [r, shown.filter((th) => th.rank === r)] as const).filter(([, ths]) => ths.length > 0)

  const copy = async (p: TicketPulse) => {
    try {
      await navigator.clipboard.writeText(`${p.say}\n`)
      setCopied(p.key)
      window.setTimeout(() => setCopied((c) => (c === p.key ? null : c)), 1600)
    } catch {
      setCopied(null)
    }
  }
  const card = (p: TicketPulse, relation?: string) => (
    <TrackerCard key={p.key} p={p} relation={relation} onOpen={onOpen} copied={copied === p.key} onCopy={() => void copy(p)} />
  )

  return (
    <div data-kit-tracker className="flex flex-col gap-5">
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
                  card(th.lead)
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
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,20rem),1fr))] gap-2">
                      {card(th.lead)}
                      {th.linked.map((l) => card(l.pulse, l.relation))}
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
  relation,
  onOpen,
  copied,
  onCopy,
}: {
  p: TicketPulse
  /** How it connects to its thread's lead ("QA sub-task", "relates to"); absent on the lead. */
  relation?: string
  onOpen: (key: string) => void
  copied: boolean
  onCopy: () => void
}) {
  const [more, setMore] = useState(false)
  const h = HEALTH_META[p.health]
  // The status itself is the journey line's job; the rest are the card's list.
  const signals = p.signals.filter((s) => s.code !== 'blocked' && s.code !== 'hold' && s.code !== 'lane')
  const visible = more ? signals : signals.slice(0, SIGNALS_SHOWN)
  const latest = p.comments[0]
  const latestIsSignal = !!latest && signals.some((s) => s.source === 'comment' && s.when === latest.when)
  const quote = latest && !latestIsSignal

  // A container: wide enough (a card alone on its row), it splits into where-it-stands | what-is-in-its-way.
  return (
    <article
      data-pulse={p.key}
      className="@container flex min-w-0 flex-col gap-2.5 rounded-2xl border bg-[var(--surface-solid)] p-3.5"
      style={{ borderColor: tint(h.color, 0.3), boxShadow: `inset 3px 0 0 ${lift(h.color)}` }}
    >
      <div className="grid min-w-0 gap-x-6 gap-y-2.5 @[44rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="flex min-w-0 flex-col gap-2.5">
          <header className="flex min-w-0 items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <button onClick={() => onOpen(p.key)} className="font-mono text-[0.71875rem] font-bold hover:underline" style={{ color: readable(STAGES[p.stage]?.color ?? '#64748b') }} title={`Open ${p.key}`}>
                  {p.key}
                </button>
                {p.qa && (
                  <span className="rounded px-1 text-[0.59375rem] font-extrabold uppercase tracking-[0.06em]" style={{ background: tint(QA_COLOR, 0.16), color: readable(QA_COLOR) }}>
                    QA
                  </span>
                )}
                {relation && <span className="truncate text-[0.65625rem] font-semibold text-[var(--muted)]">{relation}</span>}
              </div>
              <p className="line-clamp-2 text-[0.8125rem] font-semibold leading-snug text-[var(--ink)]" title={p.title}>
                {p.title}
              </p>
            </div>
            <span
              className="shrink-0 rounded-full px-2 py-0.5 text-[0.625rem] font-extrabold uppercase tracking-[0.06em]"
              style={{ background: tint(h.color, 0.12), color: readable(h.color), boxShadow: `inset 0 0 0 1px ${tint(h.color, 0.4)}` }}
            >
              {h.label}
            </span>
          </header>
          <Journey p={p} />
        </div>

        <div className="flex min-w-0 flex-col gap-2.5">
          {visible.length > 0 && (
            <ul className="flex flex-col gap-1" aria-label="What is going on">
              {visible.map((s, i) => (
                <SignalRow key={`${s.code}-${i}`} s={s} />
              ))}
            </ul>
          )}
          {signals.length > SIGNALS_SHOWN && (
            <button onClick={() => setMore((m) => !m)} aria-expanded={more} className="self-start text-[0.6875rem] font-bold text-[var(--muted)] hover:text-[var(--ink)]">
              {more ? 'Show less' : `${signals.length - SIGNALS_SHOWN} more`}
            </button>
          )}
          {quote && <CommentQuote c={latest} />}
          {!visible.length && !quote && <p className="text-[0.71875rem] text-[var(--muted)]">{p.health === 'done' ? 'Done — nothing open.' : 'Nothing in its way right now.'}</p>}
        </div>
      </div>

      <footer className="mt-auto flex items-start gap-2 rounded-xl bg-[var(--surface-2)] px-2.5 py-2">
        <p className="min-w-0 flex-1 text-[0.71875rem] leading-snug text-[var(--ink-soft)]">
          <span className="font-bold text-[var(--muted)]">Say </span>
          {p.say}
        </p>
        <motion.button
          {...PRESSABLE}
          onClick={onCopy}
          aria-label={`Copy the update for ${p.key}`}
          title="Copy this line"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[var(--line)] bg-[var(--surface-solid)] text-[var(--muted)] transition-colors hover:text-[var(--ink)]"
        >
          {copied ? <CheckIcon size={11} color={lift('#16a34a')} /> : <CopyIcon size={11} />}
        </motion.button>
      </footer>
    </article>
  )
}

/** Five segments, To Do → Done, filled to where the ticket is; a stopped ticket's segment turns rose. Hover: the history. */
function Journey({ p }: { p: TicketPulse }) {
  const stopped = p.column === 'blocked' || p.column === 'hold'
  const facts = [
    p.inLaneDays !== null && p.health !== 'done' ? (p.inLaneDays ? `${plural(p.inLaneDays, 'working day')} here` : 'moved here today') : null,
    p.bounces ? `went back ${p.bounces === 1 ? 'once' : `${p.bounces}×`}` : null,
    p.carried ? `carried over ${plural(p.carried, 'sprint')}` : null,
  ].filter(Boolean) as string[]
  const history = p.journey.map((j) => `${j.when}  ${j.label}`).join('\n')
  const here = stopped ? STOPPED : (STAGES[p.stage]?.color ?? '#64748b')
  return (
    <div title={history || undefined}>
      <div role="img" aria-label={`${p.lane} — step ${p.stage + 1} of ${STAGES.length}`} className="flex gap-1">
        {STAGES.map((s, i) => (
          <span
            key={s.column}
            className="h-1.5 flex-1 rounded-full"
            style={{ background: i < p.stage ? tint(s.color, 0.55) : i === p.stage ? lift(stopped ? STOPPED : s.color) : tint(s.color, 0.14) }}
          />
        ))}
      </div>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.6875rem] text-[var(--muted)]">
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
    <li className="flex min-w-0 items-baseline gap-2 text-[0.75rem] leading-snug">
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
    <blockquote className="rounded-xl border border-[var(--line)] px-2.5 py-2 text-[0.71875rem] leading-snug">
      <div className="mb-0.5 flex min-w-0 items-center gap-1.5 text-[0.65625rem] text-[var(--muted)]">
        <CommentIcon size={9} />
        <span className="truncate font-bold text-[var(--ink-soft)]">{c.author ?? 'Someone'}</span>
        {c.when && <span className="shrink-0">{relTime(c.when)}</span>}
        {tag && (
          <span className="ml-auto shrink-0 rounded-full px-1.5 text-[0.59375rem] font-extrabold uppercase tracking-[0.06em]" style={{ background: tint(tag.color, 0.12), color: readable(tag.color) }}>
            {tag.label}
          </span>
        )}
      </div>
      <p className="line-clamp-3 text-[var(--ink-soft)]">{c.text}</p>
    </blockquote>
  )
}
