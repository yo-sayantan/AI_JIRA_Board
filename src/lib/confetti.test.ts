// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONFETTI_COLORS, CONFETTI_MS, CONFETTI_PIECES, CONFETTI_STAGGER_MS, burstConfetti, confettiPieces } from './confetti'

/** A repeatable stand-in for Math.random (a small LCG), so the geometry is pinned, not sampled. */
function seeded(seed = 7) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32
    return s / 2 ** 32
  }
}

describe('confetti geometry', () => {
  const pieces = confettiPieces(CONFETTI_PIECES, seeded())

  it('is a small burst', () => {
    expect(pieces).toHaveLength(CONFETTI_PIECES)
    expect(CONFETTI_PIECES).toBeLessThanOrEqual(24)
  })

  it('fans upward to both sides — never straight down out of the drop', () => {
    for (const p of pieces) expect(p.dy).toBeLessThan(0)
    expect(pieces.some((p) => p.dx < -20)).toBe(true)
    expect(pieces.some((p) => p.dx > 20)).toBe(true)
    for (const p of pieces) expect(p.fall).toBeGreaterThan(0)
  })

  it('uses the board palette, led by Done green and the trophy gold', () => {
    expect(CONFETTI_COLORS.slice(0, 2)).toEqual(['#2fcf6f', '#f5b301'])
    for (const p of pieces) expect(CONFETTI_COLORS).toContain(p.color)
    expect(new Set(pieces.map((p) => p.color)).size).toBe(CONFETTI_COLORS.length)
  })

  it('leaves within one short stagger, and every piece has a real size (round ones are round)', () => {
    for (const p of pieces) {
      expect(p.delay).toBeGreaterThanOrEqual(0)
      expect(p.delay).toBeLessThan(CONFETTI_STAGGER_MS)
      expect(p.w).toBeGreaterThan(0)
      if (p.round) expect(p.h).toBe(p.w)
      else expect(p.h).toBeGreaterThan(p.w)
    }
  })
})

describe('burstConfetti', () => {
  afterEach(() => {
    document.documentElement.classList.remove('jb-no-anim')
    document.querySelectorAll('.jb-confetti').forEach((n) => n.remove())
    vi.restoreAllMocks()
    // jsdom has no Web Animations; a test that stubs it puts it back.
    delete (HTMLElement.prototype as { animate?: unknown }).animate
  })

  /** Stub Web Animations: every call is recorded and finishes when `land()` is called. */
  function stubAnimate() {
    let land = () => {}
    const finished = new Promise<void>((resolve) => (land = resolve))
    const animate = vi.fn(() => ({ finished }))
    ;(HTMLElement.prototype as { animate?: unknown }).animate = animate
    return { animate, land: () => land() }
  }

  it('shows a fixed, untouchable, hidden-from-AT layer of pieces at the drop point, and clears it when they land', async () => {
    const { animate, land } = stubAnimate()
    expect(burstConfetti(120, 340)).toBe(true)
    const layer = document.querySelector('.jb-confetti') as HTMLElement
    expect(layer).not.toBeNull()
    expect(layer.getAttribute('aria-hidden')).toBe('true')
    expect(layer.style.position).toBe('fixed')
    expect(layer.style.pointerEvents).toBe('none')
    expect([layer.style.left, layer.style.top]).toEqual(['120px', '340px'])
    expect(layer.children).toHaveLength(CONFETTI_PIECES)

    // Composite-only, never from nothing, gone at the end, and the whole flight is the documented length.
    const [frames, opts] = animate.mock.calls[0] as unknown as [Keyframe[], KeyframeAnimationOptions]
    for (const f of frames) expect(Object.keys(f).filter((k) => !['transform', 'opacity', 'offset', 'easing'].includes(k))).toEqual([])
    expect(frames[0].transform).toContain('scale(0.6)')
    expect(frames[0].easing).toBe('cubic-bezier(0.23, 1, 0.32, 1)')
    expect(frames[frames.length - 1].opacity).toBe(0)
    expect(opts.duration).toBe(CONFETTI_MS)

    land()
    await new Promise((r) => setTimeout(r, 0))
    expect(document.querySelector('.jb-confetti')).toBeNull()
  })

  it('does nothing with Preferences → Motion & animations off', () => {
    const { animate } = stubAnimate()
    document.documentElement.classList.add('jb-no-anim')
    expect(burstConfetti(10, 10)).toBe(false)
    expect(animate).not.toHaveBeenCalled()
    expect(document.querySelector('.jb-confetti')).toBeNull()
  })

  it('does nothing when the OS asks for reduced motion', () => {
    const { animate } = stubAnimate()
    const before = Object.getOwnPropertyDescriptor(window, 'matchMedia')
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (q: string) => ({ matches: q.includes('reduce'), media: q }) as unknown as MediaQueryList,
    })
    try {
      expect(burstConfetti(10, 10)).toBe(false)
      expect(animate).not.toHaveBeenCalled()
    } finally {
      if (before) Object.defineProperty(window, 'matchMedia', before)
      else delete (window as { matchMedia?: unknown }).matchMedia
    }
  })

  it('does nothing without a real drop point or without Web Animations', () => {
    stubAnimate()
    expect(burstConfetti(Number.NaN, 10)).toBe(false)
    expect(burstConfetti(10, undefined as unknown as number)).toBe(false)
    delete (HTMLElement.prototype as { animate?: unknown }).animate
    expect(burstConfetti(10, 10)).toBe(false)
    expect(document.querySelector('.jb-confetti')).toBeNull()
  })
})
