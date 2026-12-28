import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ColumnKey, Ticket } from '../types'
import { MOVE_TARGETS, targetLabel, type MoveTarget } from '../lib/columns'
import { checkMove, moveTargetOf, type TicketLookup } from '../lib/moveRules'
import { demoMoveVerdict } from '../demo'
import { moveTicketInJira, type MoveMode } from '../lib/runner'
import type { ToastFn } from './useToasts'

export interface MoveRequest {
  mode?: MoveMode
  /** ⌥ was held on drop: the user asked to move past a PR / QA gate anyway — that drop is the confirmation. */
  force?: boolean
  /** The tickets the board knows, so a sub-ticket's parent can be read for the gates. */
  lookup?: TicketLookup
  /** Where the card is now, when that is not where the ticket's data says (an Undo right after a move). */
  from?: MoveTarget
}

interface Pin {
  /** What was dropped on — QA and QA In Progress are one column, so the column alone cannot say. */
  target: MoveTarget
  column: ColumnKey
  /** Drop order — later drops sit lower in the column. */
  seq: number
  /** Status to show until the real one arrives, so badges and the QA shelf follow the card. */
  status: string
  /** Live mode: true while the move itself or its follow-up refresh is still running. */
  syncing?: boolean
  /** Live mode: true once the dump has reached `target` — the override is retired; only `bottomOrder` remains while the card stays there. */
  settled?: boolean
  /** Live mode: signature of the dump row before the drop, so a newer dump state after `syncing` ends wins even if `target` was skipped. */
  baseStamp?: string | null
}

const stampOf = (t: Ticket) => `${t.column}\0${t.status}\0${t.lastUpdate ?? ''}\0${t.sprint ?? ''}\0${t.resolved ?? ''}`

function pinState(pin: Pin, t: Ticket, demo: boolean): 'override' | 'settled' | 'expired' {
  const atTarget = moveTargetOf(t) === pin.target
  if (demo) return atTarget ? 'settled' : 'override'
  if (atTarget) return 'settled'
  if (pin.settled) return 'expired'
  if (!pin.syncing && pin.baseStamp != null && stampOf(t) !== pin.baseStamp) return 'expired'
  return 'override'
}

/**
 * Drag-and-drop status changes. The card lands at the bottom of its new column the moment it is
 * dropped and Jira is updated in the background; the user keeps working meanwhile. The move rules
 * (lib/moveRules.ts) are checked first against the cached data: the QA lane refuses outright; a PR /
 * QA gate refuses with a "Move anyway" button (⌥ on drop moves anyway, with no second question). When Jira
 * refuses, the pin is dropped and the card slides back — with "Move anyway" when the refusal was a
 * gate. A finished move offers Undo. Toasts with a button are priority toasts (useToasts): they show at
 * once, stay longer than plain ones and pause under the pointer, so Undo is always there to press. A successful move keeps the card where it was
 * dropped: the column override lasts until the follow-up refresh brings the real status through,
 * the bottom-of-column order for the rest of the session.
 */
export function useTicketMoves({
  served,
  toast,
  refreshTicket,
  demo = false,
  tickets,
}: {
  served: boolean
  toast: ToastFn
  /** Watches the server-side refresh queued by the move and swaps the fresh data in. */
  refreshTicket: (key: string, opts?: { quiet?: boolean }) => Promise<void>
  /** Demo mode: judge the move locally (same gates) and never call the server. */
  demo?: boolean
  /** The dump's raw tickets, so a pin retires once the dump catches up or Jira moves the ticket on. */
  tickets?: readonly Ticket[]
}) {
  const [pins, setPins] = useState<ReadonlyMap<string, Pin>>(new Map())
  const [movingKeys, setMovingKeys] = useState<ReadonlySet<string>>(new Set())
  const inFlight = useRef(new Set<string>())
  const seq = useRef(0)
  const rawByKey = useMemo(() => new Map((tickets ?? []).map((t) => [t.key, t] as const)), [tickets])
  const rawByKeyRef = useRef(rawByKey)
  rawByKeyRef.current = rawByKey

  const setPin = useCallback(
    (key: string, target: MoveTarget, syncing: boolean): number => {
      const nextSeq = ++seq.current
      const raw = rawByKeyRef.current.get(key)
      // QA In Progress is a space inside the QA column and Next Sprint one inside To Do: they pin the column
      // (and, for QA In Progress, a status the board reads as in progress); Next Sprint is a To Do ticket.
      const column: ColumnKey = target === 'qaip' ? 'qa' : target === 'next' ? 'todo' : target
      const settled = !demo && !!raw && moveTargetOf(raw) === target
      setPins((prev) => {
        const next = new Map(prev)
        next.set(key, {
          target,
          column,
          seq: nextSeq,
          status: target === 'next' ? 'To Do' : targetLabel(target),
          syncing,
          settled,
          baseStamp: raw ? stampOf(raw) : null,
        })
        return next
      })
      return nextSeq
    },
    [demo],
  )
  const endSync = useCallback((key: string, pinSeq: number) => {
    setPins((prev) => {
      const cur = prev.get(key)
      if (!cur || cur.seq !== pinSeq || !cur.syncing) return prev
      const next = new Map(prev)
      next.set(key, { ...cur, syncing: false })
      return next
    })
  }, [])
  const markMoving = useCallback((key: string, on: boolean) => {
    setMovingKeys((prev) => {
      const next = new Set(prev)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])

  // Toast buttons (Undo, Move anyway) run later, after re-renders: they call the latest moveTicket.
  const moveRef = useRef<(ticket: Ticket, to: MoveTarget, req?: MoveRequest) => Promise<void>>(async () => {})

  const moveTicket = useCallback(
    async (ticket: Ticket, to: MoveTarget, req: MoveRequest = {}) => {
      let mode = req.mode ?? 'normal'
      const from = req.from ?? moveTargetOf(ticket)
      const key = ticket.key
      if (to === from || !MOVE_TARGETS.has(to)) return
      const label = targetLabel(to)
      if (!served && !demo) return void toast('Moving tickets needs the local server — run `npm run serve`.', 'info')
      if (mode !== 'undo') {
        // Judged here first, from the cached data, exactly as the server will judge live Jira.
        const c = checkMove(ticket, to, req.lookup)
        if (c.kind === 'lane') return void toast(`${key} stays where it is. ${c.reason}`, 'error')
        if (c.kind === 'gate' && mode === 'normal') {
          if (req.force) mode = 'force'
          else {
            const force = { label: 'Move anyway', run: () => void moveRef.current(ticket, to, { ...req, mode: 'force' }) }
            return void toast(`${key} stays in ${targetLabel(from)}. ${c.reason}`, 'error', { action: force })
          }
        }
      }
      if (inFlight.current.has(key)) return void toast(`${key} is already being moved.`, 'info')
      inFlight.current.add(key)
      markMoving(key, true)
      const previous = pins.get(key) ?? null
      const mySeq = setPin(key, to, !demo)

      // Demo mode runs the same rules in the browser, so a refusal still bounces back.
      const verdict = demo ? demoMoveVerdict(ticket, to, mode, req.lookup) : await moveTicketInJira(key, to, mode)
      inFlight.current.delete(key)
      markMoving(key, false)

      if (!verdict.ok) {
        // Bounce back: the card returns to the column (and spot) it came from.
        setPins((prev) => {
          const next = new Map(prev)
          if (previous) next.set(key, previous)
          else next.delete(key)
          return next
        })
        if (verdict.blocked) {
          const anyway = verdict.forcible && mode === 'normal'
          toast(`${key} stays in ${targetLabel(from)}. ${verdict.reason ?? ''}`.trim(), 'error', anyway ? { action: { label: 'Move anyway', run: () => void moveRef.current(ticket, to, { ...req, mode: 'force' }) } } : undefined)
        } else toast(`Couldn't move ${key} to ${label}: ${verdict.error ?? 'unknown error'}.`, 'error')
        return
      }
      const where = demo ? 'on the demo board' : 'in Jira'
      const done = verdict.moved ? `${key} → ${verdict.status ?? label} ${where}${mode === 'force' ? ' (moved anyway)' : ''}.` : `${key} was already in ${label}.`
      // Undo puts it back where it came from — no rules: it is only returning.
      const undo = verdict.moved && mode !== 'undo' ? { action: { label: 'Undo', run: () => void moveRef.current(ticket, from, { lookup: req.lookup, mode: 'undo', from: to }) } } : undefined
      toast(done, 'success', undo)
      for (const w of verdict.warnings ?? []) toast(`${key}: ${w}`, 'info')
      // The server queued this ticket's refresh; attach to it so the real status lands on the board. Quietly: its own
      // "Fetching… / updated" toasts would only crowd the Undo out; a failure still says so.
      if (!demo) void refreshTicket(key, { quiet: true }).finally(() => endSync(key, mySeq))
    },
    [served, demo, toast, refreshTicket, pins, setPin, endSync, markMoving],
  )
  useEffect(() => {
    moveRef.current = moveTicket
  }, [moveTicket])

  // Once the dump catches up with a drop (`settled`), the status/column override is retired; once Jira moves the ticket
  // somewhere else (`expired`), the pin itself is dropped so neither the old column nor `bottomOrder` holds it back.
  useEffect(() => {
    if (demo || pins.size === 0 || !tickets) return
    setPins((prev) => {
      let next: Map<string, Pin> | null = null
      for (const [k, p] of prev) {
        const raw = rawByKey.get(k)
        if (!raw) {
          if (!p.syncing) {
            next ??= new Map(prev)
            next.delete(k)
          }
          continue
        }
        const state = pinState(p, raw, false)
        if (state === 'expired') {
          next ??= new Map(prev)
          next.delete(k)
        } else if (state === 'settled' && !p.settled) {
          next ??= new Map(prev)
          next.set(k, { ...p, settled: true })
        }
      }
      return next ?? prev
    })
  }, [demo, pins, rawByKey, tickets])

  /** Show pinned tickets in their dropped column until the dump itself catches up or moves on. */
  const applyOverrides = useCallback(
    (list: Ticket[]): Ticket[] => {
      if (pins.size === 0) return list
      return list.map((t) => {
        const pin = pins.get(t.key)
        if (!pin || pinState(pin, t, demo) !== 'override') return t
        // `queued` puts the card in (or, back in To Do, out of) the Next Sprint space before Jira's new sprint arrives.
        return { ...t, column: pin.column, status: pin.status, done: pin.column === 'done', onHold: pin.column === 'hold', queued: pin.column === 'todo' ? pin.target === 'next' : undefined }
      })
    },
    [pins, demo],
  )

  /** key → drop order, for the Board to sort dropped cards to the bottom of their column while they remain there. */
  const bottomOrder = useMemo(() => {
    const out = new Map<string, number>()
    for (const [k, p] of pins) {
      const raw = !demo && tickets ? rawByKey.get(k) : undefined
      if (raw && pinState(p, raw, false) === 'expired') continue
      out.set(k, p.seq)
    }
    return out
  }, [pins, demo, tickets, rawByKey])

  /** Demo mode → Reset: forget every move, so each card is back where the dump puts it. */
  const reset = useCallback(() => {
    setPins((prev) => (prev.size ? new Map() : prev))
    setMovingKeys((prev) => (prev.size ? new Set() : prev))
    inFlight.current.clear()
  }, [])

  return useMemo(
    () => ({ moveTicket, applyOverrides, bottomOrder, movingKeys, reset, moved: pins.size }),
    [moveTicket, applyOverrides, bottomOrder, movingKeys, reset, pins.size],
  )
}
