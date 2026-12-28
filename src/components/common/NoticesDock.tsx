import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { WarningIcon } from './Icons'
import { lift, readable } from '../../lib/tone'
import { PRESS, PRESS_SCALE, TOAST } from '../../lib/motion'

const AMBER = '#f59e0b'

/** Small, unobtrusive corner card for run notices (e.g. "Jira MCP unavailable").
 *  Collapsed to a pill by default; click to expand; × to dismiss for the session. */
export function NoticesDock({ notes, seconds = 10 }: { notes: string[]; seconds?: number }) {
  const [open, setOpen] = useState(false)
  const [hidden, setHidden] = useState(false)

  // Auto-dismiss after the Settings notification time, whether or not the card is open.
  const signature = notes.join('\n')
  useEffect(() => {
    if (!signature) return
    const t = setTimeout(() => setHidden(true), seconds * 1000)
    return () => clearTimeout(t)
  }, [signature, seconds])

  if (!notes || notes.length === 0 || hidden) return null

  return (
    <div className="fixed bottom-11 left-4 z-40 w-[min(90vw,360px)]">
      <AnimatePresence initial={false} mode="popLayout">
        {open ? (
          <motion.div
            key="card"
            layout
            {...TOAST}
            className="jb-float overflow-hidden rounded-xl border bg-[var(--surface-solid)] card-shadow"
            style={{ borderColor: 'rgba(245,158,11,0.4)' }}
          >
            <div className="flex items-center gap-2 px-3 py-2" style={{ background: 'rgba(245,158,11,0.1)' }}>
              <WarningIcon size={14} color={lift(AMBER)} />
              <span className="text-[0.75rem] font-bold" style={{ color: readable(AMBER) }}>
                {notes.length === 1 ? 'Run notice' : `Run notices (${notes.length})`}
              </span>
              <div className="ml-auto flex items-center gap-1">
                <button onClick={() => setOpen(false)} className="rounded px-1.5 py-0.5 text-[0.6875rem] text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]" title="Collapse">
                  ▾
                </button>
                <button onClick={() => setHidden(true)} className="rounded px-1.5 py-0.5 text-[0.6875rem] text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]" title="Dismiss">
                  ✕
                </button>
              </div>
            </div>
            <ul className="flex max-h-[40vh] flex-col gap-1.5 overflow-y-auto px-3 py-2.5">
              {notes.map((n, i) => (
                <li key={i} className="flex gap-1.5 text-[0.75rem] leading-relaxed text-[var(--ink-soft)]">
                  <span className="shrink-0" style={{ color: readable(AMBER) }}>
                    •
                  </span>
                  {n}
                </li>
              ))}
            </ul>
          </motion.div>
        ) : (
          <motion.div
            key="pill"
            layout
            {...TOAST}
            className="flex items-center gap-1.5"
          >
            <motion.button
              whileHover={{ y: -1 }}
              whileTap={{ scale: PRESS_SCALE }}
              transition={PRESS}
              onClick={() => setOpen(true)}
              className="jb-float flex items-center gap-2 rounded-full border bg-[var(--surface-solid)] px-3 py-1.5 text-[0.75rem] font-semibold card-shadow"
              style={{ borderColor: 'rgba(245,158,11,0.5)', color: readable(AMBER) }}
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: AMBER }} />
                <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: AMBER }} />
              </span>
              <WarningIcon size={13} color={lift(AMBER)} /> {notes.length} {notes.length === 1 ? 'notice' : 'notices'}
              <span className="opacity-70">▴</span>
            </motion.button>
            <button
              type="button"
              onClick={() => setHidden(true)}
              className="jb-float grid h-6 w-6 place-items-center rounded-full border bg-[var(--surface-solid)] text-[0.875rem] leading-none text-[var(--muted)] card-shadow hover:text-[var(--ink)]"
              style={{ borderColor: 'rgba(245,158,11,0.5)' }}
              aria-label="Dismiss notices"
              title="Dismiss"
            >
              ×
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
