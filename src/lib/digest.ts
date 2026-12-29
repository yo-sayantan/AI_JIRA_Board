import type { CompletedTicket, JiraData, PullRequest } from '../types'
import { NEXT_STEP_FULL, buildsOf, effectiveType, nextStepOf, parseSprint, prListOf, type SprintInfo } from './format'
import { readinessOf, type TicketLookup } from './moveRules'
import { HEALTH_META, buildPulse, failingBuilds, isOpenPr, isStatusEntry, laneOf as lane, plural, prName, pulseOf, stillVulnerable, stripHtml, type PulseThread, type TicketPulse } from './pulse'

/**
 * The Daily kit — the meetings around the work, built from the board's own data: a ticket tracker, a stand-up, review prep,
 * a sprint demo script and release notes. ONE source of facts: the panel shows these sections at once (no AI, works in demo mode and from
 * file://), and "Write with AI" sends the very same facts to the AI intern (ai-intern/prompts/digest-<kind>.md) with each
 * ticket's notes — the Tracker card's talking points and comments, the acceptance criteria of work to demo or release — so
 * the write-up can go into detail, but only with what the board already knows.
 */
export type DigestKind = 'tracker' | 'standup' | 'review' | 'demo' | 'release'
export type ReleasePeriod = 'sprint' | '14d' | '30d'
export type DigestTone = 'ok' | 'warn' | 'bad' | 'info'

export const DIGEST_KINDS: ReadonlyArray<{ key: DigestKind; label: string; hint: string; color: string }> = [
  { key: 'tracker', label: 'Tracker', hint: 'Every ticket: where it stands, how long, and what is in its way — blockers, errors, struggles from comments, builds and reviews', color: '#ec4899' },
  { key: 'standup', label: 'Stand-up', hint: 'What moved since the last working day, today’s focus, blockers', color: '#2f86ff' },
  { key: 'review', label: 'Review prep', hint: 'Your pull requests: ready to merge, waiting on reviewers, needing your changes', color: '#b05cff' },
  { key: 'demo', label: 'Sprint demo', hint: 'What this sprint finished and what to show, in demo order', color: '#2fcf6f' },
  { key: 'release', label: 'Release notes', hint: 'Plain-language notes of what shipped, ready to paste', color: '#ff8a1f' },
]

export interface DigestItem {
  key?: string
  title: string
  detail?: string
  tone?: DigestTone
  url?: string | null
  /** The tracker only: the ticket this one is connected to and listed under (its parent, the ticket it tests, a link). */
  linkedTo?: string
}

export interface DigestSection {
  id: string
  title: string
  /** Shown when the section has no items — it says what "nothing" means here. */
  empty: string
  items: DigestItem[]
}

export interface Digest {
  kind: DigestKind
  title: string
  subtitle: string
  builtAt: string
  sections: DigestSection[]
  /** What the AI intern receives: the same sections, compact, plus the context it needs. */
  facts: DigestFacts
}

export interface DigestFacts {
  kind: DigestKind
  date: string
  sprint: { name: string; start: string | null; end: string | null } | null
  requiredApprovals: number
  window?: { from: string; to: string; label: string }
  sections: Array<{ title: string; items: Array<{ key?: string; title: string; detail?: string; linkedTo?: string }> }>
  /** Each ticket the sections name, once: what the AI needs to say more than a line about it (`notesFor`). */
  notes?: Record<string, TicketNote>
}

/**
 * The detail behind one ticket's line — the same talking points the Tracker card shows, the latest comments it shows (minus
 * the ones a point already quotes) and, for work to demo or release, its acceptance criteria. All from the board's own data:
 * the write-up can say more, never something the board does not know.
 */
export interface TicketNote {
  points?: string[]
  comments?: Array<{ author: string | null; when: string | null; text: string }>
  criteria?: string[]
  /** A QA ticket the owner raised for QA — context for their own ticket, not their work. */
  qa?: true
}

export interface DigestOptions {
  now?: number
  requiredApprovals?: number
  period?: ReleasePeriod
  lookup?: TicketLookup
}

const MAX_ITEMS = 40
const DAY = 86_400_000

// ── small helpers ────────────────────────────────────────────────────────────

/** Local calendar date, YYYY-MM-DD. */
export function ymd(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The start of the last working day before `now` (Monday → Friday): what a stand-up reports on. */
export function lastWorkingDay(now: number): string {
  const d = new Date(now)
  const back = d.getDay() === 1 ? 3 : d.getDay() === 0 ? 2 : 1
  return ymd(now - back * DAY)
}

const onOrAfter = (when: string | null | undefined, from: string) => !!when && when.slice(0, 10) >= from

function activeSprint(data: JiraData): SprintInfo | null {
  for (const t of data.tickets ?? []) {
    const sp = parseSprint(t.sprint)
    if (sp && sp.state === 'active') return sp
  }
  return null
}

/** What a PR needs next, in words: the thing to chase. */
function prNeed(p: PullRequest, required: number): { text: string; tone: DigestTone } {
  const approvals = p.approvals ?? 0
  const open = p.openComments ?? 0
  if (p.state === 'changes') return { text: `${prName(p)} has changes requested${open ? ` · ${plural(open, 'open comment')}` : ''}`, tone: 'bad' }
  if (open > 0) return { text: `${prName(p)} · ${plural(open, 'open comment')} to resolve · ${approvals}/${required} approvals`, tone: 'warn' }
  if (approvals < required) return { text: `${prName(p)} · ${approvals}/${required} approvals — needs ${required - approvals} more`, tone: 'warn' }
  return { text: `${prName(p)} · ${approvals}/${required} approvals, no open comments — ready to merge`, tone: 'ok' }
}

function item(t: { key: string; title: string; url?: string | null }, detail?: string, tone?: DigestTone): DigestItem {
  return { key: t.key, title: t.title, detail: detail || undefined, tone, url: t.url ?? null }
}

const cap = (items: DigestItem[]) => items.slice(0, MAX_ITEMS)

// ── the five kits ────────────────────────────────────────────────────────────

function standup(data: JiraData, now: number, required: number): Pick<Digest, 'title' | 'subtitle' | 'sections'> & { window: DigestFacts['window'] } {
  const since = lastWorkingDay(now)
  const tickets = data.tickets ?? []
  const moved: DigestItem[] = []
  for (const t of tickets) {
    const bits: string[] = []
    const statuses = (t.updateLog ?? []).filter((e) => onOrAfter(e.when, since) && isStatusEntry(e.text)).map((e) => e.text as string)
    if (statuses.length) bits.push(`now ${lane(t)} (${statuses.slice(0, 3).join(' → ')})`)
    for (const p of prListOf(t)) {
      if (!onOrAfter(p.updatedAt, since)) continue
      bits.push(p.state === 'merged' ? `${prName(p)} merged` : p.state === 'declined' ? `${prName(p)} declined` : prNeed(p, required).text)
    }
    for (const b of buildsOf(t)) if (onOrAfter(b.at, since) && !b.stale) bits.push(`build #${b.number} ${b.result} on ${b.env}`)
    const newComments = (t.comments ?? []).filter((c) => onOrAfter(c.when, since)).length
    if (newComments) bits.push(plural(newComments, 'new comment'))
    if (bits.length) moved.push(item(t, bits.slice(0, 4).join(' · '), t.column === 'done' ? 'ok' : 'info'))
  }
  const ORDER = ['rev', 'qa', 'prog']
  const focus = tickets
    .filter((t) => ORDER.includes(t.column))
    .sort((a, b) => ORDER.indexOf(a.column) - ORDER.indexOf(b.column))
    .map((t) => {
      const open = prListOf(t).filter(isOpenPr)
      const step = nextStepOf(t, NEXT_STEP_FULL)
      const need = open.length ? prNeed(open[0], required) : null
      const detail = step ?? need?.text ?? (t.column === 'prog' && !prListOf(t).length ? 'No pull request yet' : undefined)
      return item(t, `${lane(t)}${detail ? ` — ${detail}` : ''}`, need?.tone === 'bad' ? 'bad' : undefined)
    })
  const pulses = new Map(tickets.map((t) => [t.key, pulseOf(t, { now, requiredApprovals: required })]))
  const blockers = tickets
    .filter((t) => t.column === 'blocked' || t.column === 'hold')
    .map((t) => {
      const lastComment = [...(t.comments ?? [])].sort((a, b) => (b.when ?? '').localeCompare(a.when ?? ''))[0]
      const since = [...(t.updateLog ?? [])].map((e) => e.when ?? '').sort().pop()
      const why = lastComment?.body ? `${lastComment.author ? `${lastComment.author}: ` : ''}“${stripHtml(lastComment.body, 140)}”` : ''
      return item(t, [lane(t), since ? `since ${since.slice(0, 10)}` : '', why].filter(Boolean).join(' · '), t.column === 'blocked' ? 'bad' : 'warn')
    })
  // Blocked in all but name: a ticket waiting on an open "is blocked by" link, or whose newest comment says it is stuck.
  for (const t of tickets) {
    const p = pulses.get(t.key)!
    if (t.column === 'blocked' || t.column === 'hold' || t.column === 'done' || p.health !== 'blocked') continue
    const why = p.signals.filter((s) => s.kind === 'blocker').slice(0, 2)
    blockers.push(item(t, [lane(t), ...why.map((s) => (s.who ? `${s.who}: ${s.text}` : s.text))].join(' · '), 'bad'))
  }
  const watch: DigestItem[] = []
  for (const t of tickets) {
    if (t.column === 'done') continue
    for (const f of failingBuilds(t)) watch.push(item(t, f.text, 'bad'))
    for (const v of stillVulnerable(t)) watch.push(item(t, v, 'bad'))
    for (const p of prListOf(t)) if (p.state === 'changes') watch.push(item(t, prNeed(p, required).text, 'bad'))
  }
  // Then what the tracker reads beyond builds and reviews: Dynatrace errors, bounce-backs, a lane held too long, error comments.
  for (const t of tickets) {
    if (t.column === 'done') continue
    for (const s of pulses.get(t.key)!.signals) {
      // "No activity" is the tracker's business; a stand-up names what went wrong, not what stayed quiet.
      if (s.source === 'dynatrace' || (s.source === 'history' && s.code !== 'idle') || (s.source === 'comment' && (s.kind === 'error' || s.kind === 'struggle'))) {
        watch.push(item(t, s.who ? `${s.who}: ${s.text}` : s.text, s.kind === 'error' ? 'bad' : 'warn'))
      }
    }
  }
  // A QA ticket raised for QA is worth a mention, but after the owner's own work — never on top.
  const qaLast = (items: DigestItem[]) => {
    const qa = new Set(tickets.filter((t) => pulses.get(t.key)!.qa).map((t) => t.key))
    return [...items.filter((i) => !qa.has(i.key ?? '')), ...items.filter((i) => qa.has(i.key ?? '')).map((i) => ({ ...i, detail: `QA ticket · ${i.detail ?? ''}` }))]
  }
  return {
    title: 'Stand-up',
    subtitle: `Since ${since} · ${plural(focus.length, 'ticket')} in flight`,
    window: { from: since, to: ymd(now), label: `since ${since}` },
    sections: [
      { id: 'yesterday', title: 'Since the last working day', empty: 'Nothing moved on your tickets since then.', items: cap(moved) },
      { id: 'today', title: 'Today’s focus', empty: 'Nothing in flight — pick up the next To Do.', items: cap(focus) },
      { id: 'blockers', title: 'Blockers', empty: 'No blockers.', items: cap(qaLast(blockers)) },
      { id: 'watch', title: 'Watch out', empty: 'No failing builds, errors, open scan findings, changes requested or stuck tickets.', items: cap(qaLast(watch)) },
    ],
  }
}

function review(data: JiraData, required: number, lookup?: TicketLookup): Pick<Digest, 'title' | 'subtitle' | 'sections'> {
  const ready: DigestItem[] = []
  const waiting: DigestItem[] = []
  const mine: DigestItem[] = []
  const proof: DigestItem[] = []
  const gates: DigestItem[] = []
  for (const t of data.tickets ?? []) {
    if (t.column === 'done') continue
    const open = prListOf(t).filter(isOpenPr)
    for (const p of open) {
      const need = prNeed(p, required)
      const age = p.updatedAt ? ` · updated ${p.updatedAt.slice(0, 10)}` : ''
      ;(need.tone === 'ok' ? ready : need.tone === 'bad' || (p.openComments ?? 0) > 0 ? mine : waiting).push(item(t, need.text + age, need.tone))
    }
    if (open.length) {
      for (const f of failingBuilds(t)) proof.push(item(t, f.text, 'bad'))
      for (const v of stillVulnerable(t)) proof.push(item(t, v, 'bad'))
    }
    if (t.column === 'rev' || t.column === 'qa') {
      const gate = readinessOf(t, lookup)?.done
      if (gate?.reason) gates.push(item(t, `${lane(t)} — Done gate: ${gate.short ?? gate.reason}`, 'warn'))
    }
  }
  const prs = ready.length + waiting.length + mine.length
  return {
    title: 'Review prep',
    subtitle: `${plural(prs, 'open pull request')} · ${required} approvals to merge`,
    sections: [
      { id: 'ready', title: 'Ready to merge', empty: 'No pull request is fully approved yet.', items: cap(ready) },
      { id: 'yours', title: 'Needs your changes', empty: 'Nothing waiting on you — no open comments or changes requested.', items: cap(mine) },
      { id: 'waiting', title: 'Waiting on reviewers', empty: 'No pull request is waiting for approvals.', items: cap(waiting) },
      { id: 'proof', title: 'Build and scan problems', empty: 'No failing build or open scan finding on a ticket with an open PR.', items: cap(proof) },
      { id: 'gates', title: 'Before Done', empty: 'Every ticket in review or QA can close once merged.', items: cap(gates) },
    ],
  }
}

function sprintWindow(data: JiraData, now: number, period: ReleasePeriod | 'sprint-or-14d'): { from: string; to: string; label: string } {
  const sp = activeSprint(data)
  if ((period === 'sprint' || period === 'sprint-or-14d') && sp?.start) return { from: sp.start, to: ymd(now), label: `${sp.name} (since ${sp.start})` }
  const days = period === '30d' ? 30 : 14
  const from = ymd(now - days * DAY)
  return { from, to: ymd(now), label: `the last ${days} days (since ${from})` }
}

const mineDone = (c: CompletedTicket) => c.mine !== false && !c.takenFromMe?.reason && !c.parentKey

function demo(data: JiraData, now: number): Pick<Digest, 'title' | 'subtitle' | 'sections'> & { window: DigestFacts['window'] } {
  const win = sprintWindow(data, now, 'sprint-or-14d')
  const byKey = new Map((data.tickets ?? []).map((t) => [t.key, t]))
  const seen = new Set<string>()
  const done: DigestItem[] = []
  let points = 0
  const add = (c: { key: string; title: string; url?: string | null; type?: string | null; storyPoints?: number | null }, prText: string) => {
    if (seen.has(c.key)) return
    seen.add(c.key)
    points += c.storyPoints ?? 0
    const rich = byKey.get(c.key)
    const show = (rich?.acceptanceCriteria ?? []).slice(0, 2).map((a) => stripHtml(a, 90))
    const bits = [effectiveType(c) ?? c.type, c.storyPoints ? `${c.storyPoints} pts` : '', prText, show.length ? `Show: ${show.join('; ')}` : '']
    done.push(item(c, bits.filter(Boolean).join(' · '), 'ok'))
  }
  for (const c of data.completed ?? []) {
    if (!mineDone(c) || !onOrAfter(c.resolved, win.from)) continue
    const merged = prListOf(c).filter((p) => p.state === 'merged')
    add(c, merged.length ? `${merged.map(prName).join(', ')} merged` : '')
  }
  for (const t of data.tickets ?? []) {
    if (t.column !== 'done' || !onOrAfter(t.lastUpdate, win.from)) continue
    const merged = prListOf(t).filter((p) => p.state === 'merged')
    add(t, merged.length ? `${merged.map(prName).join(', ')} merged` : '')
  }
  const inQa = (data.tickets ?? [])
    .filter((t) => t.column === 'qa')
    .map((t) => item(t, `${lane(t)}${prListOf(t).some((p) => p.state === 'merged') ? ' · merged' : ''}`, 'info'))
  const inReview = (data.tickets ?? []).filter((t) => t.column === 'rev').map((t) => item(t, `In Review${prListOf(t).filter(isOpenPr).length ? ` — ${prNeed(prListOf(t).filter(isOpenPr)[0], 2).text.split(' · ').slice(1).join(' · ')}` : ''}`, 'info'))
  return {
    title: 'Sprint demo',
    subtitle: `${win.label} · ${plural(done.length, 'ticket')} done${points ? ` · ${points} pts` : ''}`,
    window: win,
    sections: [
      { id: 'done', title: 'Finished — show these', empty: 'Nothing finished in this window yet.', items: cap(done) },
      { id: 'qa', title: 'In QA — show if verified', empty: 'Nothing in QA.', items: cap(inQa) },
      { id: 'review', title: 'Still in review — mention', empty: 'Nothing in review.', items: cap(inReview) },
    ],
  }
}

const FIX_RE = /bug|defect|incident|security|vulnerab/i
const OPS_RE = /support|release|tech debt|chore|maintenance|ops/i

function release(data: JiraData, now: number, period: ReleasePeriod): Pick<Digest, 'title' | 'subtitle' | 'sections'> & { window: DigestFacts['window'] } {
  const win = sprintWindow(data, now, period)
  const rows = (data.completed ?? []).filter((c) => mineDone(c) && onOrAfter(c.resolved, win.from)).sort((a, b) => (b.resolved ?? '').localeCompare(a.resolved ?? ''))
  const added: DigestItem[] = []
  const fixed: DigestItem[] = []
  const ops: DigestItem[] = []
  for (const c of rows) {
    const type = effectiveType(c) ?? c.type ?? ''
    const detail = [type, c.resolved ? `resolved ${c.resolved.slice(0, 10)}` : ''].filter(Boolean).join(' · ')
    ;(FIX_RE.test(type) ? fixed : OPS_RE.test(type) ? ops : added).push(item(c, detail, 'ok'))
  }
  return {
    title: 'Release notes',
    subtitle: `${win.label} · ${plural(rows.length, 'ticket')}`,
    window: win,
    sections: [
      { id: 'new', title: 'New and improved', empty: 'No features or improvements in this window.', items: cap(added) },
      { id: 'fixed', title: 'Fixed', empty: 'No fixes in this window.', items: cap(fixed) },
      { id: 'ops', title: 'Operations and support', empty: 'No support or release work in this window.', items: cap(ops) },
    ],
  }
}

/** One line of detail per ticket: where it stands, the two most serious things in its way, its next step. */
function trackerDetail(p: TicketPulse): string {
  const where = `${p.lane}${p.inLaneDays !== null && p.inLaneDays > 0 && p.health !== 'done' ? ` for ${plural(p.inLaneDays, 'working day')}` : ''}`
  const issues = p.signals
    .filter((s) => s.kind !== 'progress' && s.code !== 'blocked' && s.code !== 'hold' && s.code !== 'lane')
    .slice(0, 3)
    .map((s) => (s.who ? `${s.who}: ${s.text}` : s.text))
  return [where, ...issues, p.next ? `Next: ${p.next}` : ''].filter(Boolean).join(' · ')
}

const toneOf = (h: TicketPulse['health']): DigestTone => (h === 'blocked' ? 'bad' : h === 'at-risk' ? 'warn' : h === 'done' ? 'ok' : 'info')

/** One item per ticket, thread by thread: the lead, then each ticket connected to it, marked as listed under the lead. */
function threadItems(threads: PulseThread[]): DigestItem[] {
  return threads.flatMap((th) => [
    { key: th.lead.key, title: th.lead.title, url: th.lead.url, detail: trackerDetail(th.lead), tone: toneOf(th.lead.health) },
    ...th.linked.map(({ pulse, relation }) => ({
      key: pulse.key,
      title: pulse.title,
      url: pulse.url,
      detail: [relation, trackerDetail(pulse)].join(' · '),
      tone: toneOf(pulse.health),
      linkedTo: th.lead.key,
    })),
  ])
}

function tracker(data: JiraData, now: number, required: number): Pick<Digest, 'title' | 'subtitle' | 'sections'> {
  const { threads, counts, tickets } = buildPulse(data, { now, requiredApprovals: required })
  const group = (rank: PulseThread['rank']) => threadItems(threads.filter((th) => th.rank === rank))
  const own = tickets.filter((p) => p.counted).length
  const risk = tickets.filter((p) => p.counted && p.health === 'at-risk').length
  const qa = tickets.filter((p) => p.qa).length
  return {
    title: 'Ticket tracker',
    subtitle: `${plural(own, 'ticket')} of yours · ${counts.blocked} blocked · ${risk} at risk${qa ? ` · ${plural(qa, 'QA ticket')}` : ''}`,
    sections: [
      { id: 'blocked', title: HEALTH_META.blocked.label, empty: 'Nothing of yours is blocked.', items: cap(group('blocked')) },
      { id: 'risk', title: 'At risk — errors and struggles', empty: 'No failing builds, errors, bounce-backs or stuck tickets.', items: cap(group('at-risk')) },
      { id: 'track', title: HEALTH_META['on-track'].label, empty: 'Nothing else in flight.', items: cap(group('on-track')) },
      { id: 'next', title: 'Not started', empty: 'No To Do tickets.', items: cap(group('not-started')) },
      { id: 'done', title: HEALTH_META.done.label, empty: 'Nothing in Done on the board.', items: cap(group('done')) },
      { id: 'qa', title: 'QA tickets — raised for QA', empty: 'No QA ticket stands on its own.', items: cap(group(null)) },
    ],
  }
}

/** Build one kit from the dump. Pure: same data, same time, same result. */
export function buildDigest(kind: DigestKind, data: JiraData, opts: DigestOptions = {}): Digest {
  const now = opts.now ?? Date.now()
  const required = opts.requiredApprovals ?? 2
  const built =
    kind === 'tracker'
      ? { ...tracker(data, now, required), window: undefined }
      : kind === 'standup'
      ? standup(data, now, required)
      : kind === 'review'
        ? { ...review(data, required, opts.lookup), window: undefined }
        : kind === 'demo'
          ? demo(data, now)
          : release(data, now, opts.period ?? 'sprint')
  const sp = activeSprint(data)
  const notes = notesFor(built.sections, data, now, required)
  return {
    kind,
    title: built.title,
    subtitle: built.subtitle,
    builtAt: new Date(now).toISOString(),
    sections: built.sections,
    facts: {
      kind,
      date: ymd(now),
      sprint: sp ? { name: sp.name, start: sp.start, end: sp.end } : null,
      requiredApprovals: required,
      ...(built.window ? { window: built.window } : {}),
      sections: built.sections.map((s) => ({ title: s.title, items: s.items.map(({ key, title, detail, linkedTo }) => ({ key, title, detail, ...(linkedTo ? { linkedTo } : {}) })) })),
      ...(Object.keys(notes).length ? { notes } : {}),
    },
  }
}

/** A ticket's notes for the AI, once per key the sections name (a ticket can sit in several sections of the stand-up). */
export function notesFor(sections: readonly DigestSection[], data: JiraData, now: number, required: number): Record<string, TicketNote> {
  const keys = new Set(sections.flatMap((s) => s.items.flatMap((i) => (i.key ? [i.key] : []))))
  if (!keys.size) return {}
  const pulse = new Map(buildPulse(data, { now, requiredApprovals: required }).tickets.map((p) => [p.key, p]))
  // The board's copy is the richer one; finished work may only be in the archive.
  const rich = new Map<string, { acceptanceCriteria?: string[] }>()
  for (const c of data.completed ?? []) rich.set(c.key, c)
  for (const t of data.tickets ?? []) rich.set(t.key, t)
  const out: Record<string, TicketNote> = {}
  for (const key of keys) {
    const p = pulse.get(key)
    const criteria = (rich.get(key)?.acceptanceCriteria ?? []).map((a) => stripHtml(a, NOTE_TEXT_MAX)).filter(Boolean)
    if (!p && !criteria.length) continue
    // a comment a point already quotes in full is not sent twice
    const quoted = new Set(p?.signals.filter((s) => s.source === 'comment').map((s) => s.when) ?? [])
    const comments = (p?.comments ?? []).filter((c) => !quoted.has(c.when)).map(({ author, when, text }) => ({ author, when, text }))
    out[key] = {
      ...(p ? { points: p.points } : {}),
      ...(comments.length ? { comments } : {}),
      ...(criteria.length ? { criteria } : {}),
      ...(p?.qa ? { qa: true as const } : {}),
    }
  }
  return out
}

/** The kit as plain text — what Copy puts on the clipboard (pastes cleanly into Teams, Slack, email or Confluence). */
export function digestText(d: Pick<Digest, 'title' | 'subtitle' | 'sections'>): string {
  const lines = [`${d.title} — ${d.subtitle}`, '']
  for (const s of d.sections) {
    lines.push(s.title)
    if (!s.items.length) lines.push(`- ${s.empty}`)
    for (const it of s.items) lines.push(`${it.linkedTo ? '  ↳ ' : '- '}${it.key ? `${it.key} ` : ''}${it.title}${it.detail ? ` — ${it.detail}` : ''}`)
    lines.push('')
  }
  return lines.join('\n').trimEnd() + '\n'
}

/** Longest acceptance criterion kept in a note, before any trimming for size. */
const NOTE_TEXT_MAX = 600
/** Bytes of facts JSON sent to the AI. The server takes 64 KB a request (server/ai.mjs PROXY_BODY_LIMIT) — room is left
 *  for the request around the facts and for multi-byte characters. */
export const AI_FACTS_BUDGET = 46_000
/** Each step trims the notes harder; the first that fits the budget is sent. Points carry the most, so they go last. */
const NOTE_STEPS: ReadonlyArray<{ points: number; point: number; comments: number; comment: number; criteria: number; criterion: number }> = [
  { points: 14, point: 600, comments: 3, comment: 900, criteria: 8, criterion: 400 },
  { points: 10, point: 400, comments: 2, comment: 500, criteria: 6, criterion: 260 },
  { points: 8, point: 280, comments: 1, comment: 300, criteria: 4, criterion: 180 },
  { points: 5, point: 180, comments: 0, comment: 0, criteria: 2, criterion: 120 },
]
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)
const byteLength = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length
/** The first n points, but always the last one — it is the next step. */
const keepLast = (xs: readonly string[], n: number) => (xs.length <= n ? [...xs] : [...xs.slice(0, Math.max(0, n - 1)), xs[xs.length - 1]])

/** The facts as they are sent to the AI intern: at most 25 items a section, each ticket's notes trimmed in steps until the
 *  whole fits `AI_FACTS_BUDGET`. When even the tightest step does not fit (a huge board), the tickets listed first — the
 *  sections run most in need first — keep their notes while they fit, and the rest go with their line alone. */
export function factsForAi(facts: DigestFacts): DigestFacts {
  const { notes, ...rest } = facts
  const base: DigestFacts = {
    ...rest,
    sections: facts.sections.map((s) => ({
      title: s.title,
      items: s.items.slice(0, 25).map((i) => ({ key: i.key, title: i.title.slice(0, 200), detail: i.detail?.slice(0, 300), ...(i.linkedTo ? { linkedTo: i.linkedTo } : {}) })),
    })),
  }
  if (!notes) return base
  // the sent tickets, in the order the sections list them
  const order = [...new Set(base.sections.flatMap((s) => s.items.flatMap((i) => (i.key && notes[i.key] ? [i.key] : []))))]
  const trim = (cap: (typeof NOTE_STEPS)[number]) => {
    const out: Record<string, TicketNote> = {}
    for (const key of order) {
      const n = notes[key]
      const comments = (n.comments ?? []).slice(0, cap.comments).map((c) => ({ ...c, text: clip(c.text, cap.comment) }))
      out[key] = {
        ...(n.points?.length ? { points: keepLast(n.points, cap.points).map((x) => clip(x, cap.point)) } : {}),
        ...(comments.length ? { comments } : {}),
        ...(n.criteria?.length ? { criteria: n.criteria.slice(0, cap.criteria).map((x) => clip(x, cap.criterion)) } : {}),
        ...(n.qa ? { qa: true as const } : {}),
      }
    }
    return out
  }
  let tightest: Record<string, TicketNote> = {}
  for (const cap of NOTE_STEPS) {
    tightest = trim(cap)
    const out = { ...base, notes: tightest }
    if (byteLength(out) <= AI_FACTS_BUDGET) return out
  }
  const kept: Record<string, TicketNote> = {}
  for (const key of order) {
    kept[key] = tightest[key]
    if (byteLength({ ...base, notes: kept }) > AI_FACTS_BUDGET) {
      delete kept[key]
      break
    }
  }
  return Object.keys(kept).length ? { ...base, notes: kept } : base
}
