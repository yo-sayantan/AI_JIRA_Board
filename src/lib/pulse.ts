import type { ColumnKey, JiraData, PullRequest, Ticket } from '../types'
import { COLUMN_META, QA_IN_PROGRESS, isQaInProgress, mapStatusToColumn } from './columns'
import { NEXT_STEP_FULL, buildsOf, dynatraceFailedSpans, dynatraceOf, nextStepOf, prListOf, vulnFixesOf, workdaysBetween } from './format'
import { isQaTicket } from './moveRules'

/**
 * The Daily kit's ticket tracker: where each ticket stands and what is in its way, read from what the board already holds —
 * the status history (`updateLog`), comments, pull requests, Jenkins builds, Checkmarx and Dynatrace. Pure and deterministic
 * (no AI, no network), so it works in demo mode and from file://, and the AI write-up can only reword it.
 *
 * Comments are text other people wrote: every pattern below is bounded (no nested quantifiers, `\w{0,n}` tails) and each body
 * is cut to MAX_COMMENT characters before it is read (docs/AGENTS.md → "attacker-controlled input to every regex").
 */

export type SignalKind = 'blocker' | 'error' | 'struggle' | 'question' | 'review' | 'progress'
export type CommentTag = SignalKind | 'note'
export type PulseHealth = 'blocked' | 'at-risk' | 'on-track' | 'not-started' | 'done'
export type SignalSource = 'status' | 'link' | 'comment' | 'pr' | 'build' | 'scan' | 'dynatrace' | 'history' | 'brief'

export type SignalCode =
  | 'blocked'
  | 'hold'
  | 'link'
  | 'build'
  | 'scan'
  | 'dt-failed'
  | 'dt-problem'
  | 'pr-changes'
  | 'pr-comments'
  | 'pr-approvals'
  | 'pr-ready'
  | 'bounce'
  | 'lane'
  | 'carried'
  | 'idle'
  | 'comment'
  | 'open-question'

export interface PulseSignal {
  kind: SignalKind
  /** Which rule raised it — stable, for filters and tests. */
  code: SignalCode
  text: string
  source: SignalSource
  when?: string | null
  who?: string | null
}

export interface PulseComment {
  author: string | null
  when: string | null
  text: string
  tag: CommentTag
}

export interface PulseStep {
  when: string
  label: string
  column: ColumnKey
}

export interface TicketPulse {
  key: string
  title: string
  url: string | null
  type: string | null
  column: ColumnKey
  lane: string
  /** 0 To Do · 1 In Progress · 2 In Review · 3 QA · 4 Done. Blocked / On Hold keep the stage they were stopped at. */
  stage: number
  /** Working days since the last status change; null without a dated history. */
  inLaneDays: number | null
  /** Working days since anything happened (a status change, a comment, a PR or a build). */
  idleDays: number | null
  /** Times the ticket went backwards (QA → In Progress, "QA failed — reopened"). */
  bounces: number
  /** Earlier sprints the ticket was carried over from. */
  carried: number
  health: PulseHealth
  /** Most serious first: blockers, errors, struggles, questions, review, progress. */
  signals: PulseSignal[]
  /** The newest comments, each tagged by what it says. */
  comments: PulseComment[]
  /** The status history, oldest first, at most JOURNEY_MAX steps. */
  journey: PulseStep[]
  next: string | null
  /** What to cover when giving this ticket's update, point by point — full text, nothing cut. */
  points: string[]
  /** A QA ticket (moveRules.isQaTicket) — raised for QA to work on, so it never ranks the list or counts as the owner's. */
  qa: boolean
  /** On the board in its own right (data.tickets), not only nested under a parent's sub-tasks. */
  onBoard: boolean
  /** Counts as the owner's own work — on the board and not a QA ticket: the pulse strip, the badge and the order use only these. */
  counted: boolean
  parentKey: string | null
}

/**
 * Tickets that belong together — a ticket, its sub-tasks, its QA ticket, the tickets it links to on the board — shown and
 * copied side by side, so one update covers the whole piece of work. The lead is the owner's own ticket, never a QA one.
 */
export interface PulseThread {
  id: string
  lead: TicketPulse
  linked: Array<{ pulse: TicketPulse; relation: string }>
  /** Where the thread ranks: the worst health among its counted tickets; null when it holds none (QA tickets only). */
  rank: PulseHealth | null
}

export interface PulseCounts {
  inFlight: number
  blocked: number
  errors: number
  struggling: number
  review: number
  done: number
}

export interface PulseOptions {
  now?: number
  requiredApprovals?: number
  /** False for a sub-task that is only nested under its parent (someone else's). Default true. */
  onBoard?: boolean
}

/** The Daily kit's own colours: the lanes it summarises, in board order (In Progress → In Review → Done) — its chip's rim and
 *  glyph — and the rose of its "needs attention" badge (white text clears AA on it). */
export const KIT_LANES = ['#2f86ff', '#b05cff', '#2fcf6f'] as const
export const KIT_ALERT = '#e11d48'

export const STAGES: ReadonlyArray<{ column: ColumnKey; label: string; color: string }> = [
  { column: 'todo', label: 'To Do', color: '#8b94a8' },
  { column: 'prog', label: 'In Progress', color: '#2f86ff' },
  { column: 'rev', label: 'In Review', color: '#b05cff' },
  { column: 'qa', label: 'QA', color: '#6aa9a1' },
  { column: 'done', label: 'Done', color: '#2fcf6f' },
]

export const SIGNAL_META: Record<SignalKind, { label: string; color: string }> = {
  blocker: { label: 'Blocker', color: '#fb3f5f' },
  error: { label: 'Error', color: '#dc2626' },
  struggle: { label: 'Struggle', color: '#d97706' },
  question: { label: 'Question', color: '#0ea5e9' },
  review: { label: 'Review', color: '#b05cff' },
  progress: { label: 'Progress', color: '#16a34a' },
}

export const HEALTH_META: Record<PulseHealth, { label: string; color: string }> = {
  blocked: { label: 'Blocked', color: '#fb3f5f' },
  'at-risk': { label: 'At risk', color: '#f59e0b' },
  'on-track': { label: 'On track', color: '#2f86ff' },
  'not-started': { label: 'Not started', color: '#8b94a8' },
  done: { label: 'Done', color: '#2fcf6f' },
}

export const HEALTH_ORDER: readonly PulseHealth[] = ['blocked', 'at-risk', 'on-track', 'not-started', 'done']
const KIND_ORDER: readonly SignalKind[] = ['blocker', 'error', 'struggle', 'question', 'review', 'progress']

/** Working days a lane may hold a ticket before the tracker calls it a struggle. */
export const LANE_LIMIT: Partial<Record<ColumnKey, number>> = { prog: 5, rev: 3, qa: 3 }
/** Working days without any activity before an in-flight ticket counts as gone quiet. */
export const IDLE_LIMIT = 4
/** Comments older than this (calendar days) are context, not signals. */
const COMMENT_WINDOW_DAYS = 14
const MAX_COMMENT = 2000
/** Text shown in full: a comment, a question. A bound only against a pasted log, far past any real comment. */
const FULL_TEXT = 1500
const COMMENTS_SHOWN = 3
const JOURNEY_MAX = 6
const DAY = 86_400_000

// ── small helpers (shared with digest.ts) ────────────────────────────────────

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
export const isOpenPr = (p: PullRequest) => p.state !== 'merged' && p.state !== 'declined' && p.state !== 'none'
export const prName = (p: PullRequest) => `${p.repo ? `${p.repo} ` : ''}#${p.id ?? '?'}`
export const laneOf = (t: Pick<Ticket, 'column' | 'status'>) =>
  t.column === 'qa' && isQaInProgress(t.status) ? QA_IN_PROGRESS.label : (COLUMN_META[t.column]?.label ?? t.status)

export function stripHtml(s: string | null | undefined, max = 160): string {
  const text = (s ?? '')
    .slice(0, 20_000)
    .replace(/<[^>]{0,1000}>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    // Jira's raw mention markup: Cloud "[~accountid:5b10…]" names no one readable; Data Center "[~jsmith]" names a login.
    .replace(/\[~accountid:[^\]\s]{1,128}\]/g, '@someone')
    .replace(/\[~([^\]\s]{1,64})\]/g, '@$1')
    // Jira wiki markup: an embedded image "!shot.png|width=596!", a link "[text|url]" / "[url|url|smart-link]", "{{code}}".
    .replace(/!([^!\s|]{1,200}\.(?:png|jpe?g|gif|svg|webp))(?:\|[^!\n]{0,300})?!/gi, '[image]')
    .replace(/\[([^\]|\n]{1,300})\|[^\]\n]{0,600}\]/g, '$1')
    .replace(/\{\{([^}\n]{0,300})\}\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** A dump date: "2026-10-08" is a LOCAL day (not UTC midnight, which is the day before west of Greenwich). */
export function tsOf(when: string | null | undefined): number {
  if (!when) return NaN
  return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(when) ? `${when}T00:00:00` : when)
}

/** Working days after `from` up to and including `now`'s day: Monday → Wednesday is 2. */
export function workdaysSince(from: number, now: number): number | null {
  if (Number.isNaN(from)) return null
  return from > now ? 0 : workdaysBetween(from + DAY, now)
}

const days = (n: number) => plural(n, 'working day')

/** The latest build per environment that failed (not a stale carry-over). */
export function failingBuilds(t: Pick<Ticket, 'builds'>): Array<{ text: string; stage: string | null; at: string | null }> {
  const latest = new Map<string, { at: number; when: string | null; text: string; stage: string | null; bad: boolean }>()
  for (const b of buildsOf(t)) {
    const at = Date.parse(b.at ?? '') || 0
    const prev = latest.get(b.env)
    if (prev && prev.at >= at) continue
    latest.set(b.env, {
      at,
      when: b.at ?? null,
      text: `build #${b.number} ${b.result} on ${b.env}`,
      stage: b.failedStage ?? null,
      bad: !b.stale && (b.result === 'FAILURE' || b.result === 'UNSTABLE'),
    })
  }
  return [...latest.values()].filter((b) => b.bad).map((b) => ({ text: b.text, stage: b.stage, at: b.when }))
}

export function stillVulnerable(t: Pick<Ticket, 'vulnFixes'>): string[] {
  return (vulnFixesOf(t)?.items ?? []).filter((i) => i.status === 'open').map((i) => `${i.target} still present (Checkmarx)`)
}

// ── comments ─────────────────────────────────────────────────────────────────

// Bounded on purpose: whole words, fixed alternations, `\w{0,n}` tails, no nested quantifiers.
const BLOCKER_RE =
  /\b(?:blocked|blockers?|blocking|waiting (?:on|for)|still waiting|depends on|dependent on|on hold|parking|parked|no access|needs? access|access request|permissions?|(?:is|are) down|unavailable|outage)\b/i
const STRONG_ERROR_RE = /\b(?:errors?|exceptions?|stack ?traces?|[45]\d\d|null ?pointer|npe|crash\w{0,3}|timed out|time ?outs?)\b/i
const ERROR_RE = /\b(?:fail\w{0,4}|broken|breaks|bugs?|regressions?)\b/i
/** An exception class by name — NullPointerException, SocketTimeoutError — case-sensitive, so "terror" is not one. */
const EXCEPTION_NAME_RE = /\b[A-Z][A-Za-z]{0,40}(?:Exception|Error)\b/
const STRUGGLE_RE =
  /\b(?:stuck|struggl\w{0,4}|not sure|unclear|confus\w{0,4}|investigat\w{0,5}|debugging|still (?:seeing|getting|failing|happening)|workaround|can(?:no|')t reproduce|unable to|does(?:n't| not) work|not working|flaky|intermittent\w{0,2}|reopen\w{0,3})\b/i
const QUESTION_RE = /\b(?:any update|can you|could you|please confirm|clarif\w{0,6}|what happens|how should|should we)\b/i
const REVIEW_RE = /\b(?:requested changes|changes requested|code review|review comments?|approv\w{0,5})\b/i
const PROGRESS_RE = /\b(?:done|fixed|merged|deployed|resolved|completed|verified|passed|works now|looks good|lgtm|shipped)\b/i
const TAG_ORDER: readonly CommentTag[] = ['blocker', 'error', 'struggle', 'question', 'review', 'progress', 'note']

function sentenceTag(s: string): CommentTag {
  if (BLOCKER_RE.test(s)) return 'blocker'
  // A question about a failure ("what happens when the upload fails?") is a question; one that quotes an error is not.
  const strong = STRONG_ERROR_RE.test(s) || EXCEPTION_NAME_RE.test(s)
  if (s.trimEnd().endsWith('?')) return strong ? 'error' : 'question'
  if (strong || ERROR_RE.test(s)) return 'error'
  if (STRUGGLE_RE.test(s)) return 'struggle'
  if (QUESTION_RE.test(s)) return 'question'
  if (REVIEW_RE.test(s)) return 'review'
  if (PROGRESS_RE.test(s)) return 'progress'
  return 'note'
}

/** What a comment is about, by its most serious sentence: blocker > error > struggle > question > review > progress > note. */
export function classifyComment(body: string | null | undefined): CommentTag {
  const text = stripHtml(body, MAX_COMMENT)
  if (!text) return 'note'
  let best = TAG_ORDER.length - 1
  for (const s of text.split(/(?<=[.!?])\s+/).slice(0, 12)) {
    best = Math.min(best, TAG_ORDER.indexOf(sentenceTag(s)))
    if (best === 0) break
  }
  return TAG_ORDER[best]
}

// ── history ──────────────────────────────────────────────────────────────────

const STAGE_OF: Partial<Record<ColumnKey, number>> = { todo: 0, prog: 1, rev: 2, qa: 3, done: 4 }
/** Rows the fetch adds to `updateLog` that are events, not statuses (daily_fetch.py, _jira.py::build_update_log). */
const EVENT_RE = /^(?:Assigned|Refreshed|New comment)\b/

/** True for a status change in `updateLog`; false for the fetch's own event rows ("New comment (3)", "Assigned — …"). */
export function isStatusEntry(text: string | null | undefined): boolean {
  return !!text && !EVENT_RE.test(text)
}
const BACKWARD_RE = /\b(?:reopen\w{0,3}|failed|rejected|bounced)\b/i

function historyOf(t: Pick<Ticket, 'updateLog'>): Array<{ ts: number; when: string; label: string; text: string; column: ColumnKey }> {
  return (t.updateLog ?? [])
    .filter((e) => e.when && isStatusEntry(e.text))
    .map((e) => {
      const text = String(e.text).slice(0, 200)
      const label = text.replace(/\s+—.*$/, '')
      return { ts: tsOf(e.when), when: String(e.when), label, text, column: label === 'Opened' ? ('todo' as ColumnKey) : mapStatusToColumn(label) }
    })
    .filter((e) => !Number.isNaN(e.ts))
    .sort((a, b) => a.ts - b.ts)
}

// ── one ticket ───────────────────────────────────────────────────────────────

export function pulseOf(t: Ticket, opts: PulseOptions = {}): TicketPulse {
  const now = opts.now ?? Date.now()
  const required = opts.requiredApprovals ?? 2
  const lane = laneOf(t)
  const history = historyOf(t)
  const done = t.column === 'done'
  const notStarted = t.column === 'todo'

  // Stage, bounces and time in the lane, from the status history.
  let bounces = 0
  let lastBounce = ''
  let prevStage: number | null = null
  for (const h of history) {
    if (h.label === 'Opened') continue
    const st = STAGE_OF[h.column]
    if ((st !== undefined && prevStage !== null && st < prevStage) || BACKWARD_RE.test(h.text)) {
      bounces++
      lastBounce = h.text
    }
    if (st !== undefined) prevStage = st
  }
  const stage = STAGE_OF[t.column] ?? prevStage ?? 1
  const lastChange = history.length ? history[history.length - 1] : null
  const inLaneDays = workdaysSince(lastChange?.ts ?? tsOf(t.created), now)

  const comments = [...(t.comments ?? [])]
    .filter((c) => c.body)
    .sort((a, b) => (tsOf(b.when) || 0) - (tsOf(a.when) || 0))
  const activity = [
    lastChange?.ts,
    tsOf(t.lastUpdate),
    tsOf(comments[0]?.when),
    ...prListOf(t).map((p) => tsOf(p.updatedAt)),
    ...buildsOf(t).map((b) => tsOf(b.at)),
  ].filter((n): n is number => typeof n === 'number' && !Number.isNaN(n))
  const idleDays = activity.length ? workdaysSince(Math.max(...activity), now) : null

  const sprints = t.sprintCount ?? 0
  const carried = sprints > 1 ? sprints - 1 : t.sprintOverflow ? 1 : 0

  const signals: PulseSignal[] = []
  const add = (s: PulseSignal) => signals.push(s)

  // Status and links: what stops the work.
  if (t.column === 'blocked' || t.column === 'hold') {
    const what = t.column === 'hold' ? 'On hold' : 'Blocked'
    add({ kind: 'blocker', code: t.column === 'hold' ? 'hold' : 'blocked', text: `${what}${inLaneDays ? ` for ${days(inLaneDays)}` : inLaneDays === 0 ? ' since today' : ''}`, source: 'status', when: lastChange?.when })
  }
  for (const r of t.related ?? []) {
    if (!r.key || !/blocked by|depends on/i.test(r.relation ?? '') || mapStatusToColumn(r.status) === 'done') continue
    add({ kind: 'blocker', code: 'link', text: `Waiting on ${r.key}${r.status ? ` (${r.status})` : ''}`, source: 'link' })
  }

  // Proof sources: what is failing.
  for (const b of failingBuilds(t)) add({ kind: 'error', code: 'build', text: `${b.text[0].toUpperCase()}${b.text.slice(1)}${b.stage ? ` at “${b.stage}”` : ''}`, source: 'build', when: b.at })
  for (const v of stillVulnerable(t)) add({ kind: 'error', code: 'scan', text: v, source: 'scan' })
  const ev = dynatraceOf(t)
  if (ev) {
    const failed = dynatraceFailedSpans(ev)
    const read = ev.items.filter((i) => i.status === 'read' && !i.stale)
    const first = read.map((i) => i.summary?.firstFailure).find(Boolean)
    const message = read.flatMap((i) => i.summary?.errors ?? []).sort((a, b) => b.count - a.count)[0]?.message
    if (failed > 0) {
      const where = first ? ` — first in ${[first.service, first.name].filter(Boolean).join(': ')}` : ''
      add({ kind: 'error', code: 'dt-failed', text: `Dynatrace: ${plural(failed, 'failed request')}${where}${message ? ` · “${stripHtml(message, 400)}”` : ''}`, source: 'dynatrace', when: ev.fetchedAt })
    }
    const problems = read.flatMap((i) => i.summary?.problems ?? []).filter((p) => (p.status ?? '').toUpperCase() === 'ACTIVE')
    if (problems.length) add({ kind: 'error', code: 'dt-problem', text: `Dynatrace: open problem — ${stripHtml(problems[0].title, 400)}`, source: 'dynatrace', when: ev.fetchedAt })
  }

  // Review: what the pull requests need.
  for (const p of prListOf(t)) {
    if (!isOpenPr(p)) continue
    const approvals = p.approvals ?? 0
    const open = p.openComments ?? 0
    if (p.state === 'changes') add({ kind: 'review', code: 'pr-changes', text: `${prName(p)}: changes requested${open ? ` · ${plural(open, 'open comment')}` : ''}`, source: 'pr', when: p.updatedAt })
    else if (open > 0) add({ kind: 'review', code: 'pr-comments', text: `${prName(p)}: ${plural(open, 'open review comment')} · ${approvals}/${required} approvals`, source: 'pr', when: p.updatedAt })
    else if (approvals < required) add({ kind: 'review', code: 'pr-approvals', text: `${prName(p)}: ${approvals}/${required} approvals — needs ${required - approvals} more`, source: 'pr', when: p.updatedAt })
    else add({ kind: 'progress', code: 'pr-ready', text: `${prName(p)}: approved, no open comments — ready to merge`, source: 'pr', when: p.updatedAt })
  }

  // History: the shapes of a struggle.
  if (!done) {
    if (bounces > 0) add({ kind: 'struggle', code: 'bounce', text: `Went back ${bounces === 1 ? 'once' : `${bounces} times`}${lastBounce ? ` (latest: ${lastBounce})` : ''}`, source: 'history' })
    const limit = LANE_LIMIT[t.column]
    const laneTooLong = limit !== undefined && inLaneDays !== null && inLaneDays > limit
    if (laneTooLong) add({ kind: 'struggle', code: 'lane', text: `${lane} for ${days(inLaneDays!)}`, source: 'history', when: lastChange?.when })
    if (carried > 0) add({ kind: 'struggle', code: 'carried', text: `Carried over from ${plural(carried, 'earlier sprint')}`, source: 'history' })
    // Quiet since the lane change, and that time is already said ("Blocked for 5 working days")? Then it is the same fact.
    const sameFact = idleDays === inLaneDays && (laneTooLong || t.column === 'blocked' || t.column === 'hold')
    if (!notStarted && !sameFact && idleDays !== null && idleDays >= IDLE_LIMIT) add({ kind: 'struggle', code: 'idle', text: `No activity for ${days(idleDays)}`, source: 'history' })
  }

  // Comments: what people are saying, newest first.
  const shown: PulseComment[] = comments.slice(0, COMMENTS_SHOWN).map((c) => ({
    author: c.author ?? null,
    when: c.when ?? null,
    text: stripHtml(c.body, FULL_TEXT),
    tag: classifyComment(c.body),
  }))
  if (!done) {
    let fromComments = 0
    for (const c of comments) {
      if (fromComments >= 3 || now - (tsOf(c.when) || 0) > COMMENT_WINDOW_DAYS * DAY) break
      const tag = classifyComment(c.body)
      if (tag !== 'blocker' && tag !== 'error' && tag !== 'struggle' && tag !== 'question') continue
      add({ kind: tag, code: 'comment', text: `“${stripHtml(c.body, FULL_TEXT)}”`, source: 'comment', who: c.author ?? null, when: c.when })
      fromComments++
    }
    for (const q of (t.openQuestions ?? []).slice(0, 2)) add({ kind: 'question', code: 'open-question', text: `Open question: ${stripHtml(q, FULL_TEXT)}`, source: 'brief' })
  }

  signals.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind))

  const newestComment = comments[0]
  const newestBlocks = !!newestComment && classifyComment(newestComment.body) === 'blocker' && now - (tsOf(newestComment.when) || 0) <= 7 * DAY
  const health: PulseHealth = done
    ? 'done'
    : signals.some((s) => s.kind === 'blocker' && s.source !== 'comment') || newestBlocks
      ? 'blocked'
      : signals.some((s) => s.kind === 'error' || s.kind === 'struggle' || s.kind === 'blocker' || (s.kind === 'review' && /changes requested/.test(s.text)))
        ? 'at-risk'
        : notStarted
          ? 'not-started'
          : 'on-track'

  const next = done ? null : nextStepOf(t, NEXT_STEP_FULL)
  const journey: PulseStep[] = history.slice(-JOURNEY_MAX).map((h) => ({ when: h.when.slice(0, 10), label: h.text, column: h.column }))

  return {
    key: t.key,
    title: t.title,
    url: t.url ?? null,
    type: t.type ?? null,
    column: t.column,
    lane,
    stage,
    inLaneDays,
    idleDays,
    bounces,
    carried,
    health,
    signals,
    comments: shown,
    journey,
    next,
    points: pointsOf(t, { lane, inLaneDays, signals, next, done, now }),
    qa: isQaTicket(t),
    onBoard: opts.onBoard !== false,
    counted: opts.onBoard !== false && !isQaTicket(t),
    parentKey: t.parentKey ?? null,
  }
}

/** "today" · "yesterday" · "5 days ago" — when a comment was written, as said out loud. */
function ago(when: string | null | undefined, now: number): string {
  const ts = tsOf(when)
  if (Number.isNaN(ts)) return ''
  // Calendar days, not 24-hour periods: last evening is "yesterday" at nine the next morning.
  const day = (n: number) => new Date(n).setHours(0, 0, 0, 0)
  const d = Math.round((day(now) - day(ts)) / DAY)
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`
}

/** Ends a point with a full stop unless it already has one — inside a closing quote counts (“…again.”). */
const sentence = (s: string) => (!s || /[.!?][”"]?$/.test(s) ? s : `${s}.`)

/** A signal as a point: a comment names who said it and when, then quotes it in full. */
function signalPoint(s: PulseSignal, now: number): string {
  if (s.source !== 'comment') return sentence(s.text)
  const when = s.when ? ago(s.when, now) : ''
  return sentence(`${s.who ?? 'A comment'}${when ? ` (${when})` : ''}: ${s.text}`)
}

/**
 * The talking points for one ticket, in the order an update is given: where it stands and for how long, everything in its
 * way (blockers, errors, struggles, questions, review), what is ready, then the next step. Full text — a long comment or next
 * step is said in full, never cut mid-sentence.
 */
function pointsOf(
  t: Ticket,
  p: { lane: string; inLaneDays: number | null; signals: PulseSignal[]; next: string | null; done: boolean; now: number },
): string[] {
  if (p.done) {
    const merged = prListOf(t).filter((x) => x.state === 'merged')
    return [`Done${merged.length ? ` — ${merged.map(prName).join(', ')} merged` : ''}.`]
  }
  const limit = LANE_LIMIT[t.column]
  const overdue = limit !== undefined && p.signals.some((s) => s.code === 'lane')
  const stopped = p.signals.some((s) => s.code === 'blocked' || s.code === 'hold')
  const since = p.inLaneDays ? ` for ${days(p.inLaneDays)}` : p.inLaneDays === 0 ? ', since today' : ''
  const out = [sentence(`${p.lane}${since}${overdue ? ` — past the usual ${days(limit!)} for ${p.lane}` : ''}`)]
  // The status and the time in it are the first point, so they are not repeated as an issue.
  const issues = p.signals.filter((s) => s.code !== 'blocked' && s.code !== 'hold' && s.code !== 'lane')
  if (stopped && !issues.some((s) => s.kind === 'blocker' || s.source === 'comment')) out.push('No reason written on the ticket yet — add a comment saying what it waits on.')
  for (const s of issues) out.push(signalPoint(s, p.now))
  if (!issues.length && !stopped && !overdue) out.push('Nothing in its way.')
  if (p.next) out.push(sentence(`Next: ${p.next}`))
  return out
}

/** One point for a connected ticket: which it is, where it stands, and the most serious thing in its way. */
function linkedPoint(p: TicketPulse, relation: string): string {
  const issue = p.signals.find((s) => s.kind !== 'progress' && s.code !== 'blocked' && s.code !== 'hold' && s.code !== 'lane')
  const where = p.health === 'done' ? 'Done' : `${p.lane}${p.inLaneDays ? ` for ${days(p.inLaneDays)}` : ''}`
  const what = issue ? ` — ${issue.who ? `${issue.who}: ` : ''}${issue.text}` : ''
  return sentence(`${p.key} (${relation}): ${where}${what}`)
}

/** A thread lead's talking points with one point per connected ticket, before its next step — one update for the whole piece. */
export function threadPoints(th: PulseThread): string[] {
  const own = th.lead.points
  const at = own.findIndex((x) => x.startsWith('Next: '))
  const linked = th.linked.map(({ pulse, relation }) => linkedPoint(pulse, relation))
  return at < 0 ? [...own, ...linked] : [...own.slice(0, at), ...linked, ...own.slice(at)]
}

/** What a card's Copy puts on the clipboard: the ticket, then its points as a list. */
export function pointsText(p: Pick<TicketPulse, 'key' | 'title'>, points: readonly string[]): string {
  return `${p.key} ${p.title}\n${points.map((x) => `- ${x}`).join('\n')}\n`
}

// ── the board ────────────────────────────────────────────────────────────────

/**
 * Every ticket's pulse — the board's own tickets, plus the sub-tasks nested under them that are not on the board — and the
 * threads they form. Tickets: the owner's own work first, most in need first (blocked, at risk, on track, not started, done),
 * then furthest along; QA and nested tickets after. Counts: the owner's own work only.
 */
export function buildPulse(data: JiraData, opts: PulseOptions = {}): { tickets: TicketPulse[]; threads: PulseThread[]; counts: PulseCounts } {
  const top = data.tickets ?? []
  const seen = new Set(top.map((t) => t.key))
  const nested: Ticket[] = []
  for (const t of top) {
    for (const sub of t.subtasks ?? []) {
      if (!sub?.key || seen.has(sub.key)) continue
      seen.add(sub.key)
      nested.push({ ...sub, parentKey: sub.parentKey ?? t.key })
    }
  }
  const raw = new Map<string, Ticket>([...top, ...nested].map((t) => [t.key, t]))
  const tickets = [...top.map((t) => pulseOf(t, { ...opts, onBoard: true })), ...nested.map((t) => pulseOf(t, { ...opts, onBoard: false }))]
  tickets.sort(byNeed)
  return { tickets, threads: threadsOf(tickets, raw), counts: countsOf(tickets) }
}

const rankOf = (h: PulseHealth | null) => (h === null ? HEALTH_ORDER.length : HEALTH_ORDER.indexOf(h))
const byNeed = (a: TicketPulse, b: TicketPulse) =>
  Number(!a.counted) - Number(!b.counted) || rankOf(a.health) - rankOf(b.health) || b.stage - a.stage || a.key.localeCompare(b.key)

/** How a linked ticket relates to its thread's lead, in a few words ("QA sub-task", "is tested by", "linked"). */
function relationTo(p: TicketPulse, lead: TicketPulse, raw: Map<string, Ticket>): string {
  if (p.parentKey === lead.key) return p.qa ? 'QA sub-task' : 'Sub-task'
  if (lead.parentKey === p.key) return 'Parent'
  const out = raw.get(lead.key)?.related?.find((r) => r.key === p.key)?.relation
  if (out) return p.qa ? `QA · ${out}` : out
  const back = raw.get(p.key)?.related?.find((r) => r.key === lead.key)?.relation
  if (back) return p.qa ? 'QA ticket' : `${back} ${lead.key}`
  return p.qa ? 'QA ticket' : 'Linked'
}

/** Connected tickets (parent ↔ sub-task, Jira issue links between tickets here — never the epic) as threads, most in need first. */
export function threadsOf(tickets: readonly TicketPulse[], raw: Map<string, Ticket>): PulseThread[] {
  const parent = new Map<string, string>(tickets.map((p) => [p.key, p.key]))
  const find = (k: string): string => {
    let r = k
    while (parent.get(r) !== r) r = parent.get(r)!
    parent.set(k, r)
    return r
  }
  const join = (a: string, b: string) => {
    if (parent.has(a) && parent.has(b)) parent.set(find(a), find(b))
  }
  for (const p of tickets) {
    if (p.parentKey) join(p.key, p.parentKey)
    for (const r of raw.get(p.key)?.related ?? []) if (r.key && r.relation !== 'epic' && r.relation !== 'parent') join(p.key, r.key)
  }
  const groups = new Map<string, TicketPulse[]>()
  for (const p of tickets) groups.set(find(p.key), [...(groups.get(find(p.key)) ?? []), p])

  const threads: PulseThread[] = []
  for (const members of groups.values()) {
    const keys = new Set(members.map((m) => m.key))
    // The lead: the owner's own ticket before a QA or nested one, the one the others hang from, then the most in need.
    const lead = [...members].sort(
      (a, b) =>
        Number(!a.counted) - Number(!b.counted) ||
        Number(!!a.parentKey && keys.has(a.parentKey)) - Number(!!b.parentKey && keys.has(b.parentKey)) ||
        rankOf(a.health) - rankOf(b.health) ||
        b.stage - a.stage ||
        a.key.localeCompare(b.key),
    )[0]
    const counted = members.filter((m) => m.counted)
    const rank = counted.length ? HEALTH_ORDER[Math.min(...counted.map((m) => rankOf(m.health)))] : null
    const linked = members
      .filter((m) => m !== lead)
      // Your own linked tickets, then the rest of your board (QA tickets), then sub-tasks nested only under their parent.
      .sort((a, b) => Number(!a.counted) - Number(!b.counted) || Number(!a.onBoard) - Number(!b.onBoard) || a.key.localeCompare(b.key))
      .map((pulse) => ({ pulse, relation: relationTo(pulse, lead, raw) }))
    threads.push({ id: lead.key, lead, linked, rank })
  }
  return threads.sort((a, b) => rankOf(a.rank) - rankOf(b.rank) || rankOf(a.lead.health) - rankOf(b.lead.health) || b.lead.stage - a.lead.stage || a.id.localeCompare(b.id))
}

/** The pulse strip's numbers — the owner's own work only: a QA ticket raised for QA, or a team-mate's sub-task, is not. */
export function countsOf(all: readonly TicketPulse[]): PulseCounts {
  const tickets = all.filter((p) => p.counted)
  const has = (p: TicketPulse, kind: SignalKind) => p.signals.some((s) => s.kind === kind)
  return {
    inFlight: tickets.filter((p) => p.column === 'prog' || p.column === 'rev' || p.column === 'qa').length,
    blocked: tickets.filter((p) => p.health === 'blocked').length,
    errors: tickets.filter((p) => has(p, 'error')).length,
    struggling: tickets.filter((p) => p.health !== 'done' && has(p, 'struggle')).length,
    review: tickets.filter((p) => has(p, 'review')).length,
    done: tickets.filter((p) => p.health === 'done').length,
  }
}

/** The header chip's badge: the owner's own tickets that are blocked or have something failing — the ones to mention first. */
export function attentionCount(data: JiraData, opts: PulseOptions = {}): number {
  return (data.tickets ?? [])
    .map((t) => pulseOf(t, opts))
    .filter((p) => p.counted && (p.health === 'blocked' || p.signals.some((s) => s.kind === 'error'))).length
}

export type PulseFilter = 'all' | 'attention' | 'blocked' | 'errors' | 'struggling' | 'review' | 'flight' | 'done' | 'qa'

/** Whether a ticket is one a filter asks for. Every filter but All and QA is about the owner's own work, like the strip. */
export function matchesFilter(p: TicketPulse, f: PulseFilter): boolean {
  const has = (kind: SignalKind) => p.signals.some((s) => s.kind === kind)
  if (f === 'all') return true
  if (f === 'qa') return p.qa
  if (!p.counted) return false
  switch (f) {
    case 'attention':
      return p.health === 'blocked' || p.health === 'at-risk'
    case 'blocked':
      return p.health === 'blocked'
    case 'errors':
      return has('error')
    case 'struggling':
      return p.health !== 'done' && has('struggle')
    case 'review':
      return has('review')
    case 'flight':
      return p.column === 'prog' || p.column === 'rev' || p.column === 'qa'
    case 'done':
      return p.health === 'done'
    default:
      return true
  }
}
