import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CopyButton } from '../common/ui'
import { EyeOffIcon, RefreshIcon, TrophyIcon } from '../common/Icons'
import { RUN_COMMAND } from '../../lib/runner'
import { FLOW_GLYPH } from '../../lib/brand'

// Lines about THIS board (its lanes, the intern, Shipped, Raised) — no emoji tags, no stock internet phrases.
const QUIPS = [
  'Every lane folded to a rail. That is the whole board today.',
  'The intern checked Jira and came back empty-handed.',
  'Nothing in review, so nobody is waiting on your PR.',
  'Up next is empty too. Enjoy it until planning.',
  'Your last ticket is sitting in Shipped. Go have a look at it.',
  'Not a single readiness dot on the board.',
  'Stand-up will take you about four seconds.',
  'Blocked is empty. Nobody to chase today.',
  'QA has nothing of yours to test.',
  'Refresh again if you like. The answer stays the same.',
  'No tickets, so nothing can be taken from you either.',
  'Even On Hold is empty, and On Hold never empties.',
  'Your burndown is a flat line along the floor.',
  'Nothing assigned. Raised is there if you miss the feeling.',
]

/** rx/ry are fractions of the distance from the section center to its edge. */
const ORBITS: { emoji: string; rx: number; ry: number; dur: number; phase: number; spin: 1 | -1 }[] = [
  { emoji: '🎫', rx: 0.34, ry: 0.3, dur: 70, phase: 0.02, spin: 1 },
  { emoji: '✅', rx: 0.52, ry: 0.48, dur: 100, phase: 0.08, spin: -1 },
  { emoji: '🚀', rx: 0.52, ry: 0.48, dur: 100, phase: 0.58, spin: -1 },
  { emoji: '🍃', rx: 0.7, ry: 0.66, dur: 140, phase: 0.2, spin: 1 },
  { emoji: '✨', rx: 0.7, ry: 0.66, dur: 140, phase: 0.68, spin: 1 },
  { emoji: '☕', rx: 0.88, ry: 0.82, dur: 190, phase: 0.12, spin: -1 },
  { emoji: '🏆', rx: 0.88, ry: 0.82, dur: 190, phase: 0.48, spin: -1 },
  { emoji: '👀', rx: 0.88, ry: 0.82, dur: 190, phase: 0.82, spin: -1 },
]

export function FunEmptyBoard({
  served,
  refreshing,
  onRefresh,
  archivedCount = 0,
  archivedKeys = [],
  onUndo,
}: {
  served: boolean
  refreshing: boolean
  onRefresh: () => void
  archivedCount?: number
  archivedKeys?: string[]
  onUndo?: () => void
}) {
  const [i, setI] = useState(() => Math.floor(Math.random() * QUIPS.length))
  const stageRef = useRef<HTMLDivElement>(null)
  const glyphRefs = useRef<(HTMLSpanElement | null)[]>([])

  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const started = performance.now()
    let raf = 0
    const place = (now: number) => {
      const { width, height } = stage.getBoundingClientRect()
      const t = (now - started) / 1000
      ORBITS.forEach((o, n) => {
        const el = glyphRefs.current[n]
        if (!el) return
        const turns = reduce ? o.phase : o.phase + (o.spin * t) / o.dur
        const a = turns * Math.PI * 2
        const x = Math.cos(a) * o.rx * (width / 2)
        const y = Math.sin(a) * o.ry * (height / 2)
        el.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px)`
      })
      if (!reduce) raf = requestAnimationFrame(place)
    }
    place(started)
    return () => cancelAnimationFrame(raf)
  }, [])

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const arm = () => {
      timer = setTimeout(() => {
        setI((p) => (p + 1) % QUIPS.length)
        arm()
      }, 10_000 + Math.random() * 5_000)
    }
    arm()
    return () => clearTimeout(timer)
  }, [])

  return (
    <motion.div
      ref={stageRef}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="jb-empty-stage relative flex h-[calc(100dvh-11.5rem)] flex-col overflow-hidden rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-2)]"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {ORBITS.map((o, n) => (
          <span
            key={o.emoji + o.phase}
            ref={(el) => {
              glyphRefs.current[n] = el
            }}
            className="jb-orbit-emoji select-none text-[1.625rem] opacity-40"
          >
            {o.emoji}
          </span>
        ))}
      </div>

      <div className="relative z-10 flex flex-1 items-center justify-center px-6">
      <div className="max-w-lg text-center">
        <motion.div
          initial={{ scale: 0.6, rotate: -10 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 14 }}
          className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl"
          style={{ background: FLOW_GLYPH }}
        >
          <TrophyIcon size={30} color="#fff" />
        </motion.div>

        <h2 className="mb-1 text-[0.9375rem] font-bold uppercase tracking-wider text-[var(--muted)]">All clear. Go touch grass.</h2>

        <div className="flex min-h-[58px] items-center justify-center">
          <AnimatePresence mode="wait">
            <motion.p
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.4 }}
              className="text-[1.0625rem] font-semibold leading-snug text-[var(--ink)]"
            >
              {QUIPS[i]}
            </motion.p>
          </AnimatePresence>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={onRefresh}
            disabled={refreshing}
            className="jb-flow-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-[0.8125rem] font-semibold text-white disabled:opacity-60"
          >
            <span className={`inline-flex ${refreshing ? 'animate-spin' : ''}`}>
              <RefreshIcon size={15} color="#fff" />
            </span>
            {refreshing ? 'Checking…' : served ? 'Run the intern' : 'Reload'}
          </motion.button>
          {!served && <CopyButton text={RUN_COMMAND} label="Copy run command" />}
        </div>

        {!served && (
          <p className="mt-3 text-[0.71875rem] text-[var(--muted)]">
            Tip: run the intern in a terminal (or <code className="rounded bg-[var(--surface-solid)] px-1 py-0.5 font-mono">npm run serve</code> for a live button), then Reload.
          </p>
        )}
      </div>
      </div>

      {archivedCount > 0 && onUndo && (
        <div className="relative z-10 flex justify-end px-4 pb-4">
          <button
            onClick={onUndo}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface-solid)] px-3 py-1 text-[0.71875rem] text-[var(--muted)] hover:text-[var(--ink)]"
            title={`You moved ${archivedKeys.join(', ')} to Shipped — undo to bring ${archivedCount === 1 ? 'it' : 'them'} back onto the board`}
          >
            <EyeOffIcon size={13} /> {archivedCount} moved to Shipped · Undo
          </button>
        </div>
      )}
    </motion.div>
  )
}
