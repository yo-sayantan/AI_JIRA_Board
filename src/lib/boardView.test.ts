import { describe, expect, it } from 'vitest'
import type { Ticket } from '../types'
import { ALL_SECTIONS, familiesOf, groupFamilies, hasActiveWork, inHiddenSection, splitBoard } from './boardView'

const NOW = Date.parse('2026-10-10T12:00:00Z')
const held: Ticket = { key: 'H-1', title: 'Parked', status: 'On Hold', column: 'hold' }
const blocked: Ticket = { key: 'B-1', title: 'Stuck', status: 'Blocked', column: 'blocked' }
const prog: Ticket = { key: 'P-1', title: 'Busy', status: 'In Progress', column: 'prog' }
const qaWaiting: Ticket = { key: 'Q-1', title: 'Waiting', status: 'Ready for QA', column: 'qa' }
const qaTesting: Ticket = { key: 'Q-2', title: 'Testing', status: 'QA In Progress', column: 'qa' }
const all = [held, blocked, prog, qaWaiting, qaTesting]
const keys = (ts: Ticket[]) => ts.map((t) => t.key)

describe('board sections (Settings → Board sections)', () => {
  it('with everything on, each ticket goes where it lives', () => {
    const v = splitBoard(all, [], NOW, ALL_SECTIONS)
    expect(keys(v.hold)).toEqual(['H-1'])
    expect(keys(v.board)).toEqual(['B-1', 'P-1', 'Q-1', 'Q-2'])
  })

  it('Blocked off: Blocked tickets are not on the board and not counted', () => {
    const v = splitBoard(all, [], NOW, { ...ALL_SECTIONS, blocked: false })
    expect(keys(v.board)).not.toContain('B-1')
    expect(keys(v.matched)).not.toContain('B-1')
    expect(keys(v.hold)).toEqual(['H-1']) // On Hold is its own switch
  })

  it('On Hold off: held tickets are hidden — they no longer fold into To Do', () => {
    const v = splitBoard(all, [], NOW, { ...ALL_SECTIONS, onHold: false })
    expect(v.hold).toEqual([])
    expect(keys(v.board)).not.toContain('H-1')
    expect(v.board.every((t) => t.column !== 'todo')).toBe(true)
  })

  it('QA In Progress off hides only the tickets QA picked up; QA still lists what is waiting', () => {
    const v = splitBoard(all, [], NOW, { ...ALL_SECTIONS, qaInProgress: false })
    expect(keys(v.board)).toContain('Q-1')
    expect(keys(v.board)).not.toContain('Q-2')
  })

  it('a hidden ticket is never a search match', () => {
    const v = splitBoard(all, [], NOW, { ...ALL_SECTIONS, blocked: false })
    expect(inHiddenSection(blocked, { ...ALL_SECTIONS, blocked: false })).toBe(true)
    expect(inHiddenSection(prog, { blocked: false, onHold: false, qaInProgress: false })).toBe(false)
    expect(v.matched).toHaveLength(4)
  })

  it('switching sections off never makes the board look finished', () => {
    // Hidden work is still work: the empty-board celebration must not fire over it.
    expect(hasActiveWork([blocked], NOW)).toBe(true)
    expect(hasActiveWork([held], NOW)).toBe(true)
    expect(hasActiveWork([], NOW)).toBe(false)
  })
})

describe('groupFamilies — a parent and its sub-tickets sit together', () => {
  const card = (key: string, parentKey?: string): Ticket => ({ key, title: key, status: 'In Progress', column: 'prog', parentKey })

  it('pulls sub-tickets up under their parent, parent first, and leaves the rest in order', () => {
    const list = [card('A-1'), card('P-1'), card('B-1'), card('P-1-1', 'P-1'), card('C-1'), card('P-1-2', 'P-1')]
    expect(keys(groupFamilies(list))).toEqual(['A-1', 'P-1', 'P-1-1', 'P-1-2', 'B-1', 'C-1'])
  })

  it('a family sits where its highest member was, with the parent on top of it', () => {
    const list = [card('P-1-1', 'P-1'), card('A-1'), card('P-1')]
    expect(keys(groupFamilies(list))).toEqual(['P-1', 'P-1-1', 'A-1'])
  })

  it('sub-tickets whose parent is not in the list still group together', () => {
    const list = [card('S-1', 'X-9'), card('A-1'), card('S-2', 'X-9'), card('B-1')]
    expect(keys(groupFamilies(list))).toEqual(['S-1', 'S-2', 'A-1', 'B-1'])
  })

  it('reads the family from the parent’s subtasks when a sub-ticket has no parentKey', () => {
    const parent = { ...card('P-1'), subtasks: [card('P-1-1')] }
    expect(keys(groupFamilies([card('P-1-1'), card('A-1'), parent]))).toEqual(['P-1', 'P-1-1', 'A-1'])
  })

  it('a list with no families comes back unchanged', () => {
    const list = [card('A-1'), card('B-1')]
    expect(groupFamilies(list)).toBe(list)
  })

  it('familiesOf cuts the grouped list into families, for drawing', () => {
    const list = [card('A-1'), card('P-1-1', 'P-1'), card('P-1'), card('S-1', 'X-9'), card('S-2', 'X-9')]
    const fams = familiesOf(list).map((f) => ({ id: f.id, parent: f.parent?.key ?? null, subs: keys(f.subs) }))
    expect(fams).toEqual([
      { id: 'A-1', parent: 'A-1', subs: [] },
      { id: 'P-1', parent: 'P-1', subs: ['P-1-1'] },
      { id: 'X-9', parent: null, subs: ['S-1', 'S-2'] },
    ])
  })
})
