import { describe, expect, it } from 'vitest'
import { bundledDemoDump } from '../demo/data'
import type { JiraData, Ticket } from '../types'
import { attentionCount, buildPulse, classifyComment, matchesFilter, pointsText, pulseOf, threadPoints, workdaysSince } from './pulse'

// A Thursday. The tickets' histories are local dates, like the dump's.
const NOW = Date.parse('2026-10-08T09:00:00')
const t = (over: Partial<Ticket>): Ticket => ({ key: 'ABC-1', title: 'A ticket', status: 'In Progress', column: 'prog', ...over })
const codes = (p: ReturnType<typeof pulseOf>) => p.signals.map((s) => s.code)

describe('comments: what each one is about', () => {
  it.each([
    ['<p>Still waiting on the capacity numbers — chased again this morning.</p>', 'blocker'],
    ['Test environment is down for the rebuild — parking this until Thursday.', 'blocker'],
    ['Failed: a candidate matching on three rules still comes back twice. Reopening the QA task.', 'error'],
    ['Getting a NullPointerException in the mapper on every retry.', 'error'],
    ['What happens when the upload fails halfway through a chunk?', 'question'],
    ['Why does it return a 500 on the second call?', 'error'],
    ['Still seeing the duplicate rows after the patch, not sure where they come from.', 'struggle'],
    ['Requested changes on the PR: the third retry can outlast the job budget.', 'review'],
    ['Merged and deployed to QA.', 'progress'],
    ['Backoff looks like it can exceed the job budget on the third retry — worth a cap.', 'note'],
    ['', 'note'],
  ])('%s → %s', (body, tag) => {
    expect(classifyComment(body)).toBe(tag)
  })

  it('reads the most serious sentence: a blocker anywhere wins', () => {
    expect(classifyComment('Fixed the mapper. Merged. Now blocked on access to the QA database.')).toBe('blocker')
  })

  it('hostile input is fast — patterns are bounded and the body is cut first', () => {
    const nasty = `${'a'.repeat(50_000)}${' still waiting'.repeat(5_000)}${'<'.repeat(20_000)}${'?'.repeat(20_000)}`
    const start = performance.now()
    classifyComment(nasty)
    pulseOf(t({ comments: Array.from({ length: 50 }, (_, i) => ({ author: 'x', when: `2026-10-0${(i % 7) + 1}`, body: nasty })) }), { now: NOW })
    expect(performance.now() - start).toBeLessThan(500)
  })
})

describe('one ticket: stage, time in the lane, bounce-backs', () => {
  it('counts working days since the last status change (Monday → Thursday is 3)', () => {
    expect(workdaysSince(Date.parse('2026-10-05T00:00:00'), NOW)).toBe(3)
    expect(workdaysSince(Date.parse('2026-10-08T00:00:00'), NOW)).toBe(0)
    expect(workdaysSince(NaN, NOW)).toBeNull()
  })

  it('places the ticket on the To Do → Done track; a blocked one keeps the stage it stopped at', () => {
    expect(pulseOf(t({ column: 'rev', status: 'In Review' }), { now: NOW }).stage).toBe(2)
    const blocked = pulseOf(
      t({ column: 'blocked', status: 'Blocked', updateLog: [{ when: '2026-10-07', text: 'Blocked' }, { when: '2026-10-02', text: 'In Review' }, { when: '2026-09-30', text: 'In Progress' }] }),
      { now: NOW },
    )
    expect(blocked.stage).toBe(2)
    expect(blocked.health).toBe('blocked')
    expect(blocked.signals[0]).toMatchObject({ kind: 'blocker', code: 'blocked', text: 'Blocked for 1 working day' })
  })

  it('sees a bounce-back — a lane going backwards, or "QA failed — reopened" — as a struggle', () => {
    const p = pulseOf(
      t({
        column: 'rev',
        status: 'In Review',
        updateLog: [{ when: '2026-10-08', text: 'QA failed — reopened' }, { when: '2026-10-06', text: 'In Testing' }, { when: '2026-10-01', text: 'In Review' }],
      }),
      { now: NOW },
    )
    expect(p.bounces).toBe(1)
    expect(p.signals.find((s) => s.code === 'bounce')?.text).toBe('Went back once (latest: QA failed — reopened)')
    expect(p.health).toBe('at-risk')
  })

  it('the fetch\'s own rows in the history ("New comment (2)", "Assigned — initial brief") are not lane changes', () => {
    const p = pulseOf(
      t({
        column: 'blocked',
        status: 'Blocked',
        updateLog: [
          { when: '2026-10-07', text: 'New comment (2)' },
          { when: '2026-10-05', text: 'Blocked' },
          { when: '2026-10-02', text: 'Assigned — initial brief' },
          { when: '2026-10-01', text: 'In Progress' },
        ],
      }),
      { now: NOW },
    )
    expect(p.bounces).toBe(0)
    expect(p.inLaneDays).toBe(3) // since "Blocked" on Monday, not since the comment row on Wednesday
    expect(p.journey.map((j) => j.label)).toEqual(['In Progress', 'Blocked'])
  })

  it('talking points say a long comment and the next step in full — nothing is cut', () => {
    const long = `Testing in the shared environment shows the lookup ${'still failing on the second call '.repeat(12)}— needs the cache flushed.`
    const next = `Flush the cache, re-run the lookup suite on the shared environment and ${'confirm each tenant '.repeat(8)}before merging.`
    const p = pulseOf(t({ updateLog: [{ when: '2026-10-07', text: 'In Progress' }], aiNextStep: next, comments: [{ author: 'Sam', when: '2026-10-07T10:00:00Z', body: long }] }), { now: NOW })
    expect(p.points).toEqual([`In Progress for 1 working day.`, `Sam (yesterday): “${long}”`, `Next: ${next}`])
    expect(p.points.join('')).not.toContain('…')
  })

  it('a lane held too long, a carried-over sprint and a quiet ticket are struggles — said once each', () => {
    const p = pulseOf(t({ column: 'rev', status: 'In Review', sprintCount: 3, updateLog: [{ when: '2026-09-28', text: 'In Review' }] }), { now: NOW })
    expect(codes(p)).toEqual(['lane', 'carried'])
    expect(p.signals[0].text).toBe('In Review for 8 working days')
    expect(p.signals[1].text).toBe('Carried over from 2 earlier sprints')
    // quiet since the lane change = the same fact as "In Review for 8 working days": not repeated as "No activity"
    expect(p.points).toEqual(['In Review for 8 working days — past the usual 3 working days for In Review.', 'Carried over from 2 earlier sprints.'])
  })

  it('a ticket waiting on an open "is blocked by" link is blocked, whatever its lane', () => {
    const p = pulseOf(t({ related: [{ key: 'OPS-9', relation: 'is blocked by', status: 'In Progress' }, { key: 'OPS-1', relation: 'is blocked by', status: 'Done' }] }), { now: NOW })
    expect(p.signals.filter((s) => s.kind === 'blocker').map((s) => s.text)).toEqual(['Waiting on OPS-9 (In Progress)'])
    expect(p.health).toBe('blocked')
  })
})

describe('one ticket: what the proof sources and reviews say', () => {
  it('failing builds (with the stage), open scan findings, Dynatrace failures and PR needs', () => {
    const p = pulseOf(
      t({
        updateLog: [{ when: '2026-10-07', text: 'In Progress' }],
        builds: [
          { env: 'qa', repo: 'svc', branch: 'b', number: 88, result: 'FAILURE', at: '2026-10-07T10:00:00Z', failedStage: 'Integration tests' },
          { env: 'dev', repo: 'svc', branch: 'b', number: 90, result: 'FAILURE', at: '2026-10-07T10:00:00Z', stale: true },
        ],
        vulnFixes: { checkedAt: '2026-10-07T10:00:00Z', items: [{ target: 'CVE-2026-1', kind: 'cve', status: 'open' }] } as unknown as Ticket['vulnFixes'],
        dynatrace: {
          fetchedAt: '2026-10-07T10:00:00Z',
          items: [
            {
              url: 'https://abc.live.dynatrace.com/x',
              kind: 'trace',
              host: 'classic',
              tenant: 'prod',
              status: 'read',
              findings: [],
              summary: { failedSpans: 3, firstFailure: { service: 'key-service', name: 'GET /keys' }, errors: [{ message: 'SignatureMismatch', count: 3 }] },
            },
          ],
        },
        prs: [{ id: 41, repo: 'svc', state: 'comments', approvals: 1, openComments: 2 }],
      }),
      { now: NOW, requiredApprovals: 2 },
    )
    expect(p.signals.map((s) => `${s.kind}:${s.text}`)).toEqual([
      'error:Build #88 FAILURE on qa at “Integration tests”',
      'error:CVE-2026-1 still present (Checkmarx)',
      'error:Dynatrace: 3 failed requests — first in key-service: GET /keys · “SignatureMismatch”',
      'review:svc #41: 2 open review comments · 1/2 approvals',
    ])
    expect(p.health).toBe('at-risk')
  })

  it('error, blocker and struggle comments from the last two weeks become signals; older ones are only context', () => {
    const p = pulseOf(
      t({
        updateLog: [{ when: '2026-10-07', text: 'In Progress' }],
        comments: [
          { author: 'Sam', when: '2026-10-07T10:00:00Z', body: 'Getting a timeout from the gateway again.' },
          { author: 'Ana', when: '2026-09-01T10:00:00Z', body: 'Blocked on the old API.' },
        ],
      }),
      { now: NOW },
    )
    expect(p.signals).toEqual([expect.objectContaining({ kind: 'error', code: 'comment', who: 'Sam', text: '“Getting a timeout from the gateway again.”' })])
    expect(p.comments.map((c) => c.tag)).toEqual(['error', 'blocker'])
  })

  it('the newest comment saying it is stuck makes the ticket blocked; an older one only a risk', () => {
    const stuck = (bodies: string[]) =>
      pulseOf(t({ updateLog: [{ when: '2026-10-07', text: 'In Progress' }], comments: bodies.map((body, i) => ({ author: 'Sam', when: `2026-10-0${7 - i}T10:00:00Z`, body })) }), { now: NOW }).health
    expect(stuck(['Waiting on the DB team for access.'])).toBe('blocked')
    expect(stuck(['Got access, carrying on.', 'Waiting on the DB team for access.'])).toBe('at-risk')
  })

  it('done tickets carry no struggle, and say what merged', () => {
    const p = pulseOf(t({ column: 'done', status: 'Done', sprintCount: 3, prs: [{ id: 7, repo: 'svc', state: 'merged' }] }), { now: NOW })
    expect(p.health).toBe('done')
    expect(p.signals).toEqual([])
    expect(p.points).toEqual(['Done — svc #7 merged.'])
  })

  it('a stopped ticket with nothing written says so, instead of "No blockers"', () => {
    const p = pulseOf(t({ column: 'hold', status: 'On Hold', updateLog: [{ when: '2026-10-05', text: 'On Hold' }] }), { now: NOW })
    expect(p.points).toEqual(['On Hold for 3 working days.', 'No reason written on the ticket yet — add a comment saying what it waits on.'])
  })
})

describe('the board', () => {
  const demo = bundledDemoDump(Date.parse('2026-10-08T09:00:00Z'))
  const demoNow = Date.parse('2026-10-08T09:00:00Z')

  it('sorts your own work first, most in need first, and counts the pulse strip from it', () => {
    const { tickets, counts } = buildPulse(demo, { now: demoNow, requiredApprovals: 2 })
    const order = ['blocked', 'at-risk', 'on-track', 'not-started', 'done']
    const own = tickets.filter((p) => p.counted)
    expect(tickets.slice(0, own.length)).toEqual(own) // QA and nested tickets come after
    const ranks = own.map((p) => order.indexOf(p.health))
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
    expect(counts.blocked).toBeGreaterThan(0)
    expect(counts.errors).toBeGreaterThan(0)
    expect(counts.inFlight).toBe(tickets.filter((p) => matchesFilter(p, 'flight')).length)
  })

  it('the demo board shows the stories it was written to tell', () => {
    const byKey = new Map(buildPulse(demo, { now: demoNow }).tickets.map((p) => [p.key, p]))
    expect(byKey.get('DEMO-244')?.bounces).toBe(1) // QA failed — reopened
    expect(byKey.get('DEMO-210')?.signals.some((s) => s.code === 'dt-failed')).toBe(true) // the export timeout in Dynatrace
    expect(byKey.get('DEMO-248')?.signals.some((s) => s.code === 'comment' && s.kind === 'blocker')).toBe(true) // test env down
  })

  it('a ticket, its QA sub-task and its link form one thread, led by your ticket; the QA ticket does not rank it', () => {
    const data: JiraData = {
      tickets: [
        t({ key: 'D-1', column: 'rev', status: 'In Review', updateLog: [{ when: '2026-10-07', text: 'In Review' }], related: [{ key: 'D-5', relation: 'relates to', status: 'In Progress' }], subtasks: [t({ key: 'D-3', title: 'Docs', column: 'done', status: 'Done' })] }),
        t({ key: 'D-2', title: 'QA - D-1 checks', type: 'Sub-Task', column: 'blocked', status: 'Blocked', parentKey: 'D-1' }),
        t({ key: 'D-5', updateLog: [{ when: '2026-10-07', text: 'In Progress' }] }),
        t({ key: 'Q-9', title: 'QA: something else', column: 'qa', status: 'QA' }),
        t({ key: 'X-1', column: 'blocked', status: 'Blocked' }),
      ],
      completed: [],
    }
    const { threads, counts, tickets } = buildPulse(data, { now: NOW })
    expect(threads.map((th) => [th.id, th.rank, th.linked.map((l) => `${l.pulse.key}:${l.relation}`)])).toEqual([
      ['X-1', 'blocked', []],
      ['D-1', 'on-track', ['D-5:relates to', 'D-2:QA sub-task', 'D-3:Sub-task']],
      ['Q-9', null, []],
    ])
    // D-3 is nested only (not on the board): shown with its parent, never counted
    expect(tickets.find((p) => p.key === 'D-3')).toMatchObject({ onBoard: false, counted: false })
    expect(counts.blocked).toBe(1) // X-1 — not the QA ticket D-2
    expect(attentionCount(data, { now: NOW })).toBe(1)
    expect(tickets.filter((p) => matchesFilter(p, 'qa')).map((p) => p.key).sort()).toEqual(['D-2', 'Q-9'])
    expect(tickets.filter((p) => matchesFilter(p, 'blocked')).map((p) => p.key)).toEqual(['X-1'])
  })

  it('a thread lead speaks for its connected tickets, before its next step; Copy gives the points as a list', () => {
    const data: JiraData = {
      tickets: [
        t({ key: 'D-1', title: 'Export', column: 'rev', status: 'In Review', updateLog: [{ when: '2026-10-07', text: 'In Review' }], aiNextStep: 'Merge #9' }),
        t({ key: 'D-2', title: 'QA - Export', type: 'Sub-Task', column: 'blocked', status: 'Blocked', parentKey: 'D-1', updateLog: [{ when: '2026-10-07', text: 'Blocked' }], comments: [{ author: 'Ana', when: '2026-10-07T09:00:00Z', body: 'Test environment is down.' }] }),
      ],
      completed: [],
    }
    const th = buildPulse(data, { now: NOW }).threads[0]
    const points = threadPoints(th)
    expect(points).toEqual([
      'In Review for 1 working day.',
      'Nothing in its way.',
      'D-2 (QA sub-task): Blocked for 1 working day — Ana: “Test environment is down.”',
      'Next: Merge #9.',
    ])
    expect(pointsText(th.lead, points)).toBe(`D-1 Export\n${points.map((x) => `- ${x}`).join('\n')}\n`)
  })

  it('Jira wiki markup reads as text: images, links and {{code}}', () => {
    const body = 'See [ABC-9|https://jira.example.com/browse/ABC-9|smart-link] and {{Schema.xsd}}: !image-2026.png|width=596,alt="shot"! done'
    expect(pulseOf(t({ comments: [{ author: 'Sam', when: '2026-10-07T10:00:00Z', body }] }), { now: NOW }).comments[0].text).toBe('See ABC-9 and Schema.xsd: [image] done')
    const start = performance.now()
    classifyComment(`${'['.repeat(30_000)}${'|'.repeat(30_000)}${'!'.repeat(30_000)}${'{{'.repeat(15_000)}`)
    expect(performance.now() - start).toBeLessThan(500)
  })

  it('Jira mention markup reads as a name, not an account id', () => {
    const p = pulseOf(t({ comments: [{ author: 'Sam', when: '2026-10-07T10:00:00Z', body: 'Hi [~accountid:5b10a2844c20165700ede21g], and [~jsmith] — thanks' }] }), { now: NOW })
    expect(p.comments[0].text).toBe('Hi @someone, and @jsmith — thanks')
  })

  it('the header badge counts blocked and failing tickets', () => {
    const data: JiraData = {
      tickets: [
        t({ key: 'A-1', column: 'blocked', status: 'Blocked' }),
        t({ key: 'A-2', builds: [{ env: 'qa', repo: 'r', branch: 'b', number: 1, result: 'FAILURE', at: '2026-10-07T10:00:00Z' }] }),
        t({ key: 'A-3' }),
      ],
      completed: [],
    }
    expect(attentionCount(data, { now: NOW })).toBe(2)
  })
})
