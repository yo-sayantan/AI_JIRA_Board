import type { ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { Ticket } from '../../types'
import { familiesOf, type Family } from '../../lib/boardView'
import { EASE_OUT, LAYOUT, PRESS } from '../../lib/motion'
import { readable, tint } from '../../lib/tone'

/**
 * The cards of one box (a column's own box or one of its spaces), with each parent and its sub-tickets drawn as one
 * group: the sub-tickets a step in, on a faint rail in the lane's colour. Every family — a lone card too — has one
 * wrapper keyed by the family, so a card does not remount when a sub-ticket joins or leaves its parent's column. The
 * wrapper moves and leaves exactly like a card (TicketCard's layout and exit), so a group never animates on its own.
 */
export function CardList({ tickets, card, calm, accent }: { tickets: Ticket[]; card: (t: Ticket) => ReactNode; calm: boolean; accent: string }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {familiesOf(tickets).map((f) => {
        const grouped = f.subs.length > 0 && (!!f.parent || f.subs.length > 1)
        return (
          <motion.div
            key={`fam:${f.id}`}
            layout={calm ? false : 'position'}
            initial={false}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ opacity: { duration: 0.24, ease: EASE_OUT }, layout: LAYOUT, scale: PRESS }}
            role={grouped ? 'group' : undefined}
            aria-label={grouped ? familyLabel(f) : undefined}
            className="flex flex-col gap-2"
          >
            {f.parent && card(f.parent)}
            {grouped ? <SubTickets family={f} card={card} accent={accent} /> : f.subs.map(card)}
          </motion.div>
        )
      })}
    </AnimatePresence>
  )
}

function SubTickets({ family, card, accent }: { family: Family; card: (t: Ticket) => ReactNode; accent: string }) {
  const orphan = !family.parent
  return (
    <>
      {/* No parent card here to hang from: a one-line caption names it, so the group does not read as the card above's. */}
      {orphan && (
        <div className="truncate px-1 text-[0.625rem] font-semibold leading-tight" style={{ color: readable(accent) }} title={family.subs[0]?.parentTitle ?? undefined}>
          ↳ Sub-tickets of {family.id}
        </div>
      )}
      <div className="relative flex flex-col gap-2 pl-2.5">
        <span aria-hidden className="pointer-events-none absolute bottom-1.5 left-[3px] w-[2px] rounded-full" style={{ top: orphan ? 0 : -6, background: tint(accent, 0.32) }} />
        <AnimatePresence mode="popLayout" initial={false}>
          {family.subs.map(card)}
        </AnimatePresence>
      </div>
    </>
  )
}

function familyLabel(f: Family): string {
  const n = `${f.subs.length} sub-ticket${f.subs.length === 1 ? '' : 's'}`
  return f.parent ? `${f.id} and its ${n}` : `${n} of ${f.id}`
}
