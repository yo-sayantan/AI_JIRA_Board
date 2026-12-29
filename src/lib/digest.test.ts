import { describe, expect, it } from 'vitest'
import { bundledDemoDump } from '../demo/data'
import type { CompletedTicket, JiraData, Ticket } from '../types'
import { AI_FACTS_BUDGET, DIGEST_KINDS, buildDigest, digestText, factsForAi, lastWorkingDay, ymd } from './digest'

const NOW = Date.parse('2026-10-08T09:00:00Z')
const demo = bundledDemoDump(NOW)
const at = (iso: string) => Date.parse(iso)

describe('the Daily kit: one source of facts for the panel and the AI', () => {
  it.each(DIGEST_KINDS.map((k) => [k.key]))('%s builds sections, and the AI gets exactly the same items', (kind) => {
    const d = buildDigest(kind, demo, { now: NOW, requiredApprovals: 2 })
    expect(d.sections.length).toBeGreaterThanOrEqual(3)
    expect(d.facts.kind).toBe(kind)
    expect(d.facts.sections.map((s) => s.title)).toEqual(d.sections.map((s) => s.title))
    d.sections.forEach((s, i) => expect(d.facts.sections[i].items.map((x) => x.key)).toEqual(s.items.map((x) => x.key)))
    for (const s of d.sections) expect(s.empty).toBeTruthy()
  })

  it('is pure: same data and time, same result', () => {
    expect(buildDigest('standup', demo, { now: NOW })).toEqual(buildDigest('standup', demo, { now: NOW }))
  })

  it('the stand-up looks back to the last working day — Friday on a Monday', () => {
    expect(lastWorkingDay(at('2026-10-12T09:00:00'))).toBe('2026-10-09') // Monday → Friday
    expect(lastWorkingDay(at('2026-10-08T09:00:00'))).toBe('2026-10-07') // Thursday → Wednesday
    expect(lastWorkingDay(at('2026-10-11T09:00:00'))).toBe('2026-10-09') // Sunday → Friday
  })
})

const t = (over: Partial<Ticket>): Ticket => ({ key: 'ABC-1', title: 'A ticket', status: 'In Progress', column: 'prog', ...over })
const data = (tickets: Ticket[], extra: Partial<JiraData> = {}): JiraData => ({ tickets, completed: [], ...extra })

describe('stand-up', () => {
  const now = at('2026-10-08T09:00:00')
  it('reports what moved since the last working day: lane changes, PRs, builds, comments', () => {
    const d = buildDigest(
      'standup',
      data([
        t({
          key: 'ABC-1',
          column: 'rev',
          status: 'In Review',
          updateLog: [{ when: '2026-10-07', text: 'In Review' }, { when: '2026-10-01', text: 'In Progress' }],
          prs: [{ id: 41, repo: 'svc', state: 'comments', approvals: 1, openComments: 0, updatedAt: '2026-10-07T15:00:00Z' }],
          builds: [{ env: 'dev', repo: 'svc', branch: 'b', number: 87, result: 'FAILURE', at: '2026-10-07T16:00:00Z' }],
          comments: [{ author: 'Sam', when: '2026-10-07T10:00:00Z', body: 'hi' }],
        }),
        t({ key: 'ABC-2', updateLog: [{ when: '2026-09-30', text: 'In Progress' }] }),
      ]),
      { now, requiredApprovals: 2 },
    )
    const moved = d.sections.find((s) => s.id === 'yesterday')!
    expect(moved.items.map((i) => i.key)).toEqual(['ABC-1'])
    expect(moved.items[0].detail).toContain('now In Review')
    expect(moved.items[0].detail).toContain('svc #41 · 1/2 approvals — needs 1 more')
    expect(moved.items[0].detail).toContain('build #87 FAILURE on dev')
    expect(moved.items[0].detail).toContain('1 new comment')
    const watch = d.sections.find((s) => s.id === 'watch')!
    expect(watch.items[0].detail).toBe('build #87 FAILURE on dev')
  })

  it('reports lane changes only — the fetch\'s "New comment (2)" row is counted as a comment, not a status', () => {
    const d = buildDigest(
      'standup',
      data([t({ key: 'ABC-9', updateLog: [{ when: '2026-10-07', text: 'New comment (2)' }, { when: '2026-10-07', text: 'In Progress' }], comments: [{ author: 'Sam', when: '2026-10-07T10:00:00Z', body: 'hi' }] })]),
      { now, requiredApprovals: 2 },
    )
    expect(d.sections.find((s) => s.id === 'yesterday')!.items[0].detail).toBe('now In Progress (In Progress) · 1 new comment')
  })

  it("puts review first in today's focus and uses the brief's next step", () => {
    const d = buildDigest(
      'standup',
      data([
        t({ key: 'ABC-3', column: 'prog' }),
        t({ key: 'ABC-4', column: 'rev', status: 'In Review', aiNextStep: 'Ask a second reviewer on #9' }),
        t({ key: 'ABC-5', column: 'qa', status: 'QA In Progress' }),
        t({ key: 'ABC-6', column: 'todo', status: 'To Do' }),
      ]),
      { now },
    )
    const focus = d.sections.find((s) => s.id === 'today')!
    expect(focus.items.map((i) => i.key)).toEqual(['ABC-4', 'ABC-5', 'ABC-3'])
    expect(focus.items[0].detail).toBe('In Review — Ask a second reviewer on #9')
    expect(focus.items[1].detail).toBe('QA In Progress')
    expect(focus.items[2].detail).toBe('In Progress — No pull request yet')
  })

  it('lists blockers with the latest comment as the why', () => {
    const d = buildDigest(
      'standup',
      data([
        t({
          key: 'ABC-7',
          column: 'blocked',
          status: 'Blocked',
          updateLog: [{ when: '2026-10-02', text: 'Blocked' }],
          comments: [
            { author: 'Old', when: '2026-09-01', body: 'old' },
            { author: 'Priya', when: '2026-10-05T08:00:00Z', body: '<p>Waiting on <b>capacity</b> numbers</p>' },
          ],
        }),
      ]),
      { now },
    )
    expect(d.sections.find((s) => s.id === 'blockers')!.items[0].detail).toBe('Blocked · since 2026-10-02 · Priya: “Waiting on capacity numbers”')
  })
})

describe('stand-up: blockers and watch-outs the tracker finds', () => {
  const now = at('2026-10-08T09:00:00')
  it('a ticket waiting on an open blocker link is a blocker even outside the Blocked lane', () => {
    const d = buildDigest('standup', data([t({ key: 'L-1', related: [{ key: 'OPS-9', relation: 'is blocked by', status: 'In Progress' }] })]), { now })
    expect(d.sections.find((s) => s.id === 'blockers')!.items.map((i) => [i.key, i.detail])).toEqual([['L-1', 'In Progress · Waiting on OPS-9 (In Progress)']])
  })

  it('watch out adds bounce-backs and error comments, but not "no activity"', () => {
    const d = buildDigest(
      'standup',
      data([
        t({
          key: 'W-1',
          column: 'rev',
          status: 'In Review',
          updateLog: [{ when: '2026-10-07', text: 'QA failed — reopened' }, { when: '2026-10-05', text: 'QA' }],
          comments: [{ author: 'Rahul', when: '2026-10-07T08:00:00Z', body: 'Failed: rows still come back twice.' }],
        }),
        t({ key: 'W-2', updateLog: [{ when: '2026-10-07', text: 'In Progress' }], lastUpdate: '2026-09-20' }),
      ]),
      { now },
    )
    const watch = d.sections.find((s) => s.id === 'watch')!.items.map((i) => `${i.key} ${i.detail}`)
    expect(watch).toContain('W-1 Went back once (latest: QA failed — reopened)')
    expect(watch).toContain('W-1 Rahul: “Failed: rows still come back twice.”')
    expect(watch.some((w) => w.includes('No activity'))).toBe(false)
  })
})

describe('ticket tracker', () => {
  const now = at('2026-10-08T09:00:00')
  it('groups every ticket by how it is doing, each with where it is, what is in its way and its next step', () => {
    const d = buildDigest(
      'tracker',
      data([
        t({ key: 'T-1', column: 'blocked', status: 'Blocked', updateLog: [{ when: '2026-10-06', text: 'Blocked' }] }),
        t({ key: 'T-2', column: 'rev', status: 'In Review', updateLog: [{ when: '2026-10-07', text: 'In Review' }], builds: [{ env: 'qa', repo: 'r', branch: 'b', number: 9, result: 'FAILURE', at: '2026-10-07T10:00:00Z' }] }),
        t({ key: 'T-3', updateLog: [{ when: '2026-10-07', text: 'In Progress' }], aiNextStep: 'Open the PR' }),
        t({ key: 'T-4', column: 'todo', status: 'To Do' }),
        t({ key: 'T-5', column: 'done', status: 'Done' }),
      ]),
      { now, requiredApprovals: 2 },
    )
    const keys = (id: string) => d.sections.find((s) => s.id === id)!.items.map((i) => i.key)
    expect([keys('blocked'), keys('risk'), keys('track'), keys('next'), keys('done')]).toEqual([['T-1'], ['T-2'], ['T-3'], ['T-4'], ['T-5']])
    const detail = (k: string) => d.sections.flatMap((s) => s.items).find((i) => i.key === k)!.detail
    expect(detail('T-1')).toBe('Blocked for 2 working days')
    expect(detail('T-2')).toBe('In Review for 1 working day · Build #9 FAILURE on qa')
    expect(detail('T-3')).toBe('In Progress for 1 working day · Next: Open the PR')
    expect(d.subtitle).toBe('5 tickets of yours · 1 blocked · 1 at risk')
  })

  it('lists connected tickets under their lead, and QA tickets with no ticket of yours last', () => {
    const d = buildDigest(
      'tracker',
      data([
        t({ key: 'D-1', column: 'rev', status: 'In Review', updateLog: [{ when: '2026-10-07', text: 'In Review' }] }),
        t({ key: 'D-2', title: 'QA - D-1 checks', type: 'Sub-Task', column: 'blocked', status: 'Blocked', parentKey: 'D-1', updateLog: [{ when: '2026-10-07', text: 'Blocked' }] }),
        t({ key: 'Q-9', title: 'QA: old feature regression', column: 'qa', status: 'QA' }),
      ]),
      { now, requiredApprovals: 2 },
    )
    // D-2 is blocked, but it is a QA ticket: it rides under D-1 (on track) instead of topping the Blocked section
    expect(d.sections.find((s) => s.id === 'blocked')!.items).toEqual([])
    const track = d.sections.find((s) => s.id === 'track')!.items
    expect(track.map((i) => [i.key, i.linkedTo])).toEqual([['D-1', undefined], ['D-2', 'D-1']])
    expect(track[1].detail).toMatch(/^QA sub-task · Blocked/)
    expect(d.sections.find((s) => s.id === 'qa')!.items.map((i) => i.key)).toEqual(['Q-9'])
    expect(d.facts.sections.find((s) => s.title === 'On track')!.items[1]).toMatchObject({ key: 'D-2', linkedTo: 'D-1' })
    expect(digestText(d)).toContain('\n  ↳ D-2 QA - D-1 checks — QA sub-task · Blocked')
  })

  it('the stand-up names QA tickets after your own, marked as QA', () => {
    const d = buildDigest(
      'standup',
      data([
        t({ key: 'Q-1', title: 'QA - checks', column: 'blocked', status: 'Blocked', updateLog: [{ when: '2026-10-06', text: 'Blocked' }] }),
        t({ key: 'M-1', column: 'blocked', status: 'Blocked', updateLog: [{ when: '2026-10-06', text: 'Blocked' }] }),
      ]),
      { now },
    )
    const blockers = d.sections.find((s) => s.id === 'blockers')!.items
    expect(blockers.map((i) => i.key)).toEqual(['M-1', 'Q-1'])
    expect(blockers[1].detail).toMatch(/^QA ticket · Blocked/)
  })
})

describe('review prep', () => {
  it('sorts open PRs into ready, yours and waiting, and leaves merged / declined out', () => {
    const d = buildDigest(
      'review',
      data([
        t({ key: 'R-1', column: 'rev', prs: [{ id: 1, state: 'approved', approvals: 2, openComments: 0 }] }),
        t({ key: 'R-2', column: 'rev', prs: [{ id: 2, state: 'comments', approvals: 2, openComments: 3 }] }),
        t({ key: 'R-3', column: 'rev', prs: [{ id: 3, state: 'comments', approvals: 0, openComments: 0 }] }),
        t({ key: 'R-4', column: 'rev', prs: [{ id: 4, state: 'changes', approvals: 0, openComments: 1 }] }),
        t({ key: 'R-5', column: 'rev', prs: [{ id: 5, state: 'merged', approvals: 2 }, { id: 6, state: 'declined' }] }),
      ]),
      { requiredApprovals: 2 },
    )
    const keys = (id: string) => d.sections.find((s) => s.id === id)!.items.map((i) => i.key)
    expect(keys('ready')).toEqual(['R-1'])
    expect(keys('yours')).toEqual(['R-2', 'R-4'])
    expect(keys('waiting')).toEqual(['R-3'])
    expect(d.subtitle).toBe('4 open pull requests · 2 approvals to merge')
  })
})

describe('release notes and the sprint demo', () => {
  const now = at('2026-10-20T09:00:00')
  const completed = [
    { key: 'C-1', title: 'Export to CSV', type: 'Story', resolved: '2026-10-15', mine: true },
    { key: 'C-2', title: 'Crash on empty report', type: 'Bug', resolved: '2026-10-14' },
    { key: 'C-3', title: 'Rotate certificates', type: 'Support', resolved: '2026-10-13' },
    { key: 'C-4', title: 'Old work', type: 'Story', resolved: '2026-08-01' },
    { key: 'C-5', title: 'Taken from me', type: 'Story', resolved: '2026-10-16', takenFromMe: { reason: 'reassigned', reasons: ['reassigned'] } },
    { key: 'C-6', title: 'Someone else’s parent', type: 'Story', resolved: '2026-10-16', mine: false },
  ] as CompletedTicket[]
  it('groups shipped work as new, fixed and operations — never taken or context rows', () => {
    const d = buildDigest('release', data([], { completed }), { now, period: '30d' })
    const keys = (id: string) => d.sections.find((s) => s.id === id)!.items.map((i) => i.key)
    expect(keys('new')).toEqual(['C-1'])
    expect(keys('fixed')).toEqual(['C-2'])
    expect(keys('ops')).toEqual(['C-3'])
    expect(d.facts.window?.from).toBe(ymd(now - 30 * 86_400_000))
  })

  it('the demo covers the active sprint and says what to show from the acceptance criteria', () => {
    const sprint = 'Team Sprint 7 (active · 2026-10-12 → 2026-10-23)'
    const d = buildDigest(
      'demo',
      data([t({ key: 'C-1', column: 'done', status: 'Done', sprint, acceptanceCriteria: ['CSV opens in Excel', 'Headers match'] })], { completed }),
      { now },
    )
    const done = d.sections.find((s) => s.id === 'done')!
    expect(done.items.map((i) => i.key)).toEqual(['C-1', 'C-2', 'C-3'])
    expect(done.items[0].detail).toContain('Show: CSV opens in Excel; Headers match')
    expect(d.facts.sprint?.name).toBe('Team Sprint 7')
    expect(d.subtitle).toContain('since 2026-10-12')
  })
})

describe('copy text', () => {
  it('pastes cleanly: title, then each section as a list, empty sections say so', () => {
    const text = digestText({
      title: 'Stand-up',
      subtitle: 'Since 2026-10-07',
      sections: [
        { id: 'a', title: 'Done', empty: 'Nothing.', items: [{ key: 'ABC-1', title: 'Thing', detail: 'merged' }] },
        { id: 'b', title: 'Blockers', empty: 'No blockers.', items: [] },
      ],
    })
    expect(text).toBe('Stand-up — Since 2026-10-07\n\nDone\n- ABC-1 Thing — merged\n\nBlockers\n- No blockers.\n')
  })
})

describe('the detail the AI gets: each ticket\'s notes', () => {
  const now = at('2026-10-08T09:00:00')
  const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length

  it('sends each ticket its talking points, the comments no point quotes, and its acceptance criteria', () => {
    const d = buildDigest(
      'standup',
      data([
        t({
          key: 'ABC-1',
          column: 'blocked',
          status: 'Blocked',
          updateLog: [{ when: '2026-10-06', text: 'Blocked' }],
          comments: [
            { author: 'Sam', when: '2026-10-07T10:00:00Z', body: 'Blocked: waiting on the test environment to come back.' },
            { author: 'Lee', when: '2026-10-05T10:00:00Z', body: 'Spoke to the data team about the field names.' },
          ],
          acceptanceCriteria: ['<p>Users can <b>export</b> the report</p>'],
        }),
      ]),
      { now, requiredApprovals: 2 },
    )
    const keys = new Set(d.sections.flatMap((s) => s.items.map((i) => i.key)))
    expect(Object.keys(d.facts.notes!)).toEqual([...keys])
    const n = d.facts.notes!['ABC-1']
    expect(n.points!.length).toBeGreaterThan(1)
    // the blocker comment is quoted in full as a point, so it is not sent a second time — the other comment is
    expect(n.points!.join(' ')).toContain('waiting on the test environment to come back')
    expect(n.comments!.map((c) => c.author)).toEqual(['Lee'])
    expect(n.comments![0].text).toBe('Spoke to the data team about the field names.')
    expect(n.criteria).toEqual(['Users can export the report'])
  })

  it('finished work in the archive carries its acceptance criteria; QA tickets say they are QA', () => {
    const completed = [{ key: 'C-1', title: 'Export to CSV', type: 'Story', resolved: '2026-10-07', mine: true, acceptanceCriteria: ['CSV opens in Excel'] }] as CompletedTicket[]
    const rel = buildDigest('release', data([], { completed }), { now, period: '30d' })
    expect(rel.facts.notes!['C-1']).toEqual({ criteria: ['CSV opens in Excel'] })
    const tr = buildDigest('tracker', data([t({ key: 'Q-9', title: 'QA: old feature regression', column: 'qa', status: 'QA' })]), { now })
    expect(tr.facts.notes!['Q-9'].qa).toBe(true)
  })

  it('a small board goes to the AI with its notes whole', () => {
    const d = buildDigest('tracker', demo, { now: NOW, requiredApprovals: 2 })
    const sent = factsForAi(d.facts)
    expect(Object.keys(sent.notes ?? {}).length).toBeGreaterThan(0)
    for (const [key, n] of Object.entries(sent.notes!)) expect(n.points).toEqual(d.facts.notes![key].points)
    expect(bytes(sent)).toBeLessThanOrEqual(AI_FACTS_BUDGET)
  })

  it('a busy board stays inside the server\'s request limit: notes are trimmed, the next step kept', () => {
    const long = (i: number) => `Investigated the failing step ${i} and found the mapping is off by one; `.repeat(30)
    const tickets = Array.from({ length: 60 }, (_, i) =>
      t({
        key: `BIG-${i + 1}`,
        title: `A long ticket title number ${i + 1} `.repeat(8),
        column: i % 3 === 0 ? 'blocked' : 'prog',
        status: i % 3 === 0 ? 'Blocked' : 'In Progress',
        updateLog: [{ when: '2026-10-01', text: i % 3 === 0 ? 'Blocked' : 'In Progress' }],
        comments: [0, 1, 2].map((j) => ({ author: `Person ${j}`, when: `2026-10-0${7 - j}T10:00:00Z`, body: long(j) })),
        acceptanceCriteria: Array.from({ length: 8 }, (_, j) => `Criterion ${j}: `.repeat(40)),
      }),
    )
    const d = buildDigest('tracker', data(tickets), { now, requiredApprovals: 2 })
    expect(bytes(d.facts)).toBeGreaterThan(AI_FACTS_BUDGET)
    const sent = factsForAi(d.facts)
    expect(bytes(sent)).toBeLessThanOrEqual(AI_FACTS_BUDGET)
    // only tickets that are sent carry notes (25 a section), the first listed — the blocked ones — before the rest
    const order = [...new Set(sent.sections.flatMap((s) => s.items.map((i) => i.key!)))]
    const kept = Object.keys(sent.notes ?? {})
    expect(kept.length).toBeGreaterThan(5)
    expect(kept).toEqual(order.slice(0, kept.length))
    expect(sent.sections[0].title).toBe('Blocked')
    expect(kept).toContain(sent.sections[0].items[0].key)
    // each keeps its last point — the next step — however hard it was trimmed
    for (const [key, n] of Object.entries(sent.notes!)) {
      const full = d.facts.notes![key].points!
      const last = n.points![n.points!.length - 1].replace(/…$/, '')
      expect(full[full.length - 1].startsWith(last)).toBe(true)
    }
  })

  it('trims before it drops: a board just over the budget keeps every ticket\'s notes, shorter', () => {
    const tickets = Array.from({ length: 12 }, (_, i) =>
      t({
        key: `MID-${i + 1}`,
        updateLog: [{ when: '2026-10-01', text: 'In Progress' }],
        comments: [0, 1, 2].map((j) => ({ author: `Person ${j}`, when: `2026-10-0${7 - j}T10:00:00Z`, body: `Looked into the export path ${j}; `.repeat(40) })),
        acceptanceCriteria: Array.from({ length: 8 }, (_, j) => `Criterion ${j}: `.repeat(40)),
      }),
    )
    const d = buildDigest('tracker', data(tickets), { now, requiredApprovals: 2 })
    expect(bytes(d.facts)).toBeGreaterThan(AI_FACTS_BUDGET)
    const sent = factsForAi(d.facts)
    expect(bytes(sent)).toBeLessThanOrEqual(AI_FACTS_BUDGET)
    expect(Object.keys(sent.notes!).sort()).toEqual(Object.keys(d.facts.notes!).sort())
  })

  it('an AI request never carries more than the budget, whatever the kit', () => {
    for (const k of DIGEST_KINDS) expect(bytes(factsForAi(buildDigest(k.key, demo, { now: NOW, requiredApprovals: 2 }).facts))).toBeLessThanOrEqual(AI_FACTS_BUDGET)
  })
})
