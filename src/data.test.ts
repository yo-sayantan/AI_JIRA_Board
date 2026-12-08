import { describe, expect, it } from 'vitest'
import type { JiraData, Ticket } from './types'
import { loadData } from './data'

const dump = (...tickets: Ticket[]): JiraData => ({ tickets, completed: [], notes: [] })
const load = (...tickets: Ticket[]) => loadData(dump(...tickets), new Set()).data.tickets

describe('loading a dump: where a QA ticket is placed', () => {
  const qaSub: Ticket = { key: 'T-2', title: 'QA: verify the flow', type: 'Sub-task', status: 'In Progress', column: 'prog', parentKey: 'T-1' }

  it('shows a QA sub-ticket the QA team works under In Progress as QA, not among the dev stages', () => {
    expect(load(qaSub)[0].column).toBe('qa')
  })
  it('does this for a dump written before the rule existed (the stored column was prog)', () => {
    expect(load({ ...qaSub, column: 'rev', status: 'In Review' })[0].column).toBe('qa')
  })
  it('files a QA ticket In validation (the QA team working status) in QA even in a dump that stored it elsewhere', () => {
    expect(load({ ...qaSub, status: 'In validation', column: 'prog' })[0].column).toBe('qa')
    expect(load({ ...qaSub, status: 'In validation', column: undefined as never })[0].column).toBe('qa')
  })
  it('keeps a dev ticket, and a QA ticket that is not started or finished, where the dump put it', () => {
    expect(load({ key: 'T-3', title: 'Implement the flow', type: 'Sub-task', status: 'In Progress', column: 'prog' })[0].column).toBe('prog')
    expect(load({ ...qaSub, status: 'To Do', column: 'todo' })[0].column).toBe('todo')
    expect(load({ ...qaSub, status: 'Done', column: 'done', resolved: new Date().toISOString() })[0].column).toBe('done')
  })
})

describe('loading a dump: a link shows the linked ticket’s current status', () => {
  // The story was not touched for days, so the fetch kept its old copy — and the link snapshot in it.
  const task: Ticket = { key: 'T-678', title: 'Fix the tests', status: 'In Progress', column: 'prog' }
  const story: Ticket = { key: 'T-603', title: 'Restore the tests', status: 'In Progress', column: 'prog', related: [{ key: 'T-678', relation: 'is being processed in the following parent issue', status: 'To Do' }, { key: 'X-1', status: 'Open' }] }

  it('takes the status from the linked ticket the dump has, and leaves links to unknown tickets alone', () => {
    const [, s] = load(task, story)
    expect(s.related).toEqual([{ key: 'T-678', relation: 'is being processed in the following parent issue', status: 'In Progress' }, { key: 'X-1', status: 'Open' }])
  })

  it('fixes links on nested sub-tasks, Raised rows and the archive too', () => {
    const parent: Ticket = { key: 'T-1', title: 'Parent', status: 'In Progress', column: 'prog', subtasks: [{ ...story, key: 'T-1-1' }] }
    const raw: JiraData = { tickets: [task, parent], completed: [{ ...story, key: 'C-1' }], raised: [{ ...story, key: 'R-1' }], notes: [] }
    const { data } = loadData(raw, new Set())
    expect(data.tickets[1].subtasks![0].related![0].status).toBe('In Progress')
    expect(data.raised![0].related![0].status).toBe('In Progress')
    expect(data.completed[0].related![0].status).toBe('In Progress')
  })

  it('leaves links that are already current untouched', () => {
    const fine: Ticket = { ...story, related: [{ key: 'T-678', status: 'In Progress' }] }
    expect(load(task, fine)[1].related).toBe(fine.related)
  })
})
