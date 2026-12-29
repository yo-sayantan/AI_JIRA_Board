import { describe, expect, it } from 'vitest'
import { DIALOG, EASE_DRAWER, EASE_OUT, FILL, HOVER_SCALE, LIFT, POPOVER, PRESS, PRESSABLE, PRESSED, PRESS_SCALE, RECEDE, RECEDE_REST, SCRIM, TOAST, flickDismisses, project } from './motion'

/** The starting scale of a token, whether it is written as motion's `scale` or inside a `transform` string. */
const startScale = (m: { initial: Record<string, unknown> }) =>
  typeof m.initial.scale === 'number' ? m.initial.scale : Number(/scale\(([\d.]+)\)/.exec(String(m.initial.transform))?.[1])

const duration = (t: { transition: { duration: number } }) => t.transition.duration

describe('motion tokens', () => {
  it('press feedback is firm but subtle, and fast', () => {
    expect(PRESS_SCALE).toBeGreaterThanOrEqual(0.95)
    expect(PRESS_SCALE).toBeLessThanOrEqual(0.98)
    expect(HOVER_SCALE).toBeLessThanOrEqual(1.05)
    expect((PRESS as { duration: number }).duration).toBeLessThanOrEqual(0.16)
    expect((FILL as { duration: number }).duration).toBeLessThanOrEqual(0.3)
    expect((FILL as { bounce: number }).bounce).toBe(0)
  })

  it('never eases in: every curve starts fast (first control point rises at least as fast as it runs)', () => {
    for (const [x1, y1] of [EASE_OUT, EASE_DRAWER]) expect(y1).toBeGreaterThanOrEqual(x1)
  })

  it('nothing appears from nothing', () => {
    for (const m of [DIALOG, POPOVER, TOAST]) expect(startScale(m)).toBeGreaterThanOrEqual(0.9)
  })

  it('gesture and entrance tokens use motion shorthands, never a transform string', () => {
    // A `transform` string animated back to an element's resting `none` is zeroed by motion — `scale(1.04)` returns to
    // `scale(0)` — so every header button that was hovered or pressed shrank to nothing and could not be clicked. At rest a
    // string also leaves `transform: scale(1)`: a new containing block and stacking context. Shorthands rest at `none`.
    const tokens = [PRESSABLE.whileHover, PRESSABLE.whileTap, LIFT, PRESSED, DIALOG.initial, DIALOG.animate, DIALOG.exit, POPOVER.initial, POPOVER.animate, POPOVER.exit, RECEDE, RECEDE_REST, TOAST.initial, TOAST.animate, TOAST.exit]
    for (const t of tokens) expect(t, JSON.stringify(t)).not.toHaveProperty('transform')
    expect(PRESSABLE.whileTap.scale).toBe(PRESS_SCALE)
    expect(RECEDE_REST.scale).toBe(1)
  })

  it('exits are faster than entrances, and UI stays under 300 ms', () => {
    for (const m of [SCRIM, DIALOG, POPOVER, TOAST]) {
      expect(duration(m.exit)).toBeLessThan(duration(m.animate))
      expect(duration(m.animate)).toBeLessThanOrEqual(0.3)
    }
  })
})

describe('momentum (apple-design)', () => {
  it('projects a flick the way scroll deceleration would (d = 0.998)', () => {
    expect(project(0)).toBe(0)
    expect(project(1000)).toBeCloseTo(499, 0)
    expect(project(-1000)).toBeCloseTo(-499, 0)
  })

  it('a quick flick dismisses even from a short drag; a slow short drag springs back', () => {
    expect(flickDismisses(60, 900, 800)).toBe(true) // 60 + 449 > 400
    expect(flickDismisses(60, 50, 800)).toBe(false)
    expect(flickDismisses(450, 0, 800)).toBe(true) // dragged past half
    expect(flickDismisses(300, -800, 800)).toBe(false) // thrown back toward open
    expect(flickDismisses(-40, 0, 800)).toBe(false) // rubber-banding past open
  })
})

describe('motion in the source', () => {
  // Every component, as text (Vite's glob; no Node APIs needed). Vitest reads a .css file as an empty string, so the
  // stylesheet half of these rules is enforced in tests/test_styles.py (NeverShip).
  const sources = import.meta.glob(['../**/*.tsx', '../**/*.css'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  const offending = (re: RegExp) => Object.keys(sources).filter((f) => re.test(sources[f]))

  it('reads the source tree', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20)
  })

  it('never transitions `all` — name the properties', () => {
    expect(offending(/\btransition-all\b|transition:\s*all\b/)).toEqual([])
  })

  it('never uses ease-in on UI', () => {
    expect(offending(/ease:\s*['"]easeIn['"]|\bease-in\b(?!-out)/)).toEqual([])
  })

  it('no hover or press handler animates a transform string (it would be zeroed on the way back)', () => {
    expect(offending(/while(Hover|Tap)=\{[^}]*\btransform:/)).toEqual([])
  })

  it('springs come from the tokens — a hand-tuned one only in the decorative entrances the guide allows', () => {
    // docs/AGENTS.md: "Never a new hand-tuned spring in a component — change the token." The logo's entrance and the two
    // empty-board marks keep their own (rare, decorative); anything else that settles uses PRESS / DRAWER / FILL….
    const allowed = ['header/Header.tsx', 'board/EmptyState.tsx', 'board/FunEmptyBoard.tsx']
    const tuned = offending(/type:\s*'spring',\s*(stiffness|damping|mass)\b/).filter((f) => !f.includes('/lib/') && !allowed.some((a) => f.endsWith(a)))
    expect(tuned).toEqual([])
  })
})
