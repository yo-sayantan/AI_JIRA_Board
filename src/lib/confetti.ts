/**
 * The board's one celebration: a small confetti burst where a ticket is dropped into Done.
 *
 * Decorative and rare (a few times a day at most), so it keeps its own values like the logo's entrance and the gold
 * sheen do (docs/AGENTS.md → motion tokens) — but its curves are the shared tokens. It is fired on the drop the board
 * ACCEPTS, on the same frame, from the drop point: a refused drop, an Undo or a move within Done gets none.
 *
 * Web Animations on `transform` and `opacity` only, in a fixed, pointer-events-none layer appended to <body>: nothing in
 * it touches layout, so the columns' post-drop settle (Board.tsx `SETTLE_MS`) is undisturbed, and the layer removes
 * itself when the last piece lands. Nothing at all when Preferences → "Motion & animations" is off or the OS asks for
 * reduced motion (`themeMotionAllowed`) — the success toast is the feedback then.
 */
import { EASE_IN_OUT, EASE_OUT } from './motion'
import { themeMotionAllowed } from './themeTransition'
import { lift } from './tone'

/** Done green and the trophy's gold lead; the lane colours fill in. Raw hex — `lift` is applied where it is painted. */
export const CONFETTI_COLORS = ['#2fcf6f', '#f5b301', '#2f86ff', '#b05cff', '#ec4899', '#ff8a1f'] as const
export const CONFETTI_PIECES = 18
/** Whole flight. Long for UI, right for a rare celebration: up to the apex in the first ~45%, then a drift down. */
export const CONFETTI_MS = 900
/** Pieces leave within this many ms of each other, so the burst reads as one pop with a little texture. */
export const CONFETTI_STAGGER_MS = 40

export interface ConfettiPiece {
  /** Offset at the apex, px from the drop point (dy < 0 is up). */
  dx: number
  dy: number
  /** How far it drifts down after the apex, px. */
  fall: number
  /** Degrees turned over the whole flight. */
  spin: number
  color: (typeof CONFETTI_COLORS)[number]
  w: number
  h: number
  round: boolean
  delay: number
}

const cubic = (c: readonly number[]) => `cubic-bezier(${c.join(', ')})`

/**
 * The burst's geometry, pure so tests can pin it. Pieces fan UPWARD across ±75° of straight up — evenly, then jittered
 * a little so it does not look like a sprinkler head — and gravity is added after the apex.
 */
export function confettiPieces(count = CONFETTI_PIECES, rand: () => number = Math.random): ConfettiPiece[] {
  const fan = (5 * Math.PI) / 6
  return Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (count > 1 ? i / (count - 1) - 0.5 : 0) * fan + (rand() - 0.5) * 0.25
    const dist = 55 + rand() * 55
    const round = i % 3 === 0
    const w = 5 + rand() * 3
    return {
      dx: Math.cos(angle) * dist,
      dy: Math.sin(angle) * dist,
      fall: 40 + rand() * 40,
      spin: (rand() - 0.5) * 540,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      w,
      h: round ? w : w * 1.6,
      round,
      delay: rand() * CONFETTI_STAGGER_MS,
    }
  })
}

/**
 * Burst at viewport point (x, y). Returns whether anything was shown: false when motion is not allowed, the point is
 * not a real position, or the browser has no Web Animations (jsdom).
 */
export function burstConfetti(x: number, y: number, doc: Document = document): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !doc.body) return false
  if (!themeMotionAllowed(doc)) return false
  if (typeof doc.body.animate !== 'function') return false

  const layer = doc.createElement('div')
  layer.className = 'jb-confetti'
  layer.setAttribute('aria-hidden', 'true')
  Object.assign(layer.style, { position: 'fixed', left: `${x}px`, top: `${y}px`, width: '0', height: '0', pointerEvents: 'none', zIndex: '150' })
  doc.body.appendChild(layer)

  const flights = confettiPieces().map((p) => {
    const el = doc.createElement('span')
    Object.assign(el.style, {
      position: 'absolute',
      left: `${-p.w / 2}px`,
      top: `${-p.h / 2}px`,
      width: `${p.w}px`,
      height: `${p.h}px`,
      borderRadius: p.round ? '50%' : '1.5px',
      background: lift(p.color),
    })
    layer.appendChild(el)
    return el.animate(
      [
        // Never from nothing: a piece starts at 60% size, already visible, at the drop point.
        { transform: 'translate(0px, 0px) rotate(0deg) scale(0.6)', opacity: 1, easing: cubic(EASE_OUT) },
        // The pop decelerates into the apex (strong ease-out), then the drift starts from rest (ease-in-out) and fades.
        { transform: `translate(${p.dx}px, ${p.dy}px) rotate(${p.spin / 2}deg) scale(1)`, opacity: 1, offset: 0.45, easing: cubic(EASE_IN_OUT) },
        { transform: `translate(${p.dx * 1.15}px, ${p.dy + p.fall}px) rotate(${p.spin}deg) scale(0.9)`, opacity: 0 },
      ],
      { duration: CONFETTI_MS, delay: p.delay, fill: 'forwards' },
    )
  })
  void Promise.allSettled(flights.map((a) => a.finished)).then(() => layer.remove())
  return true
}
