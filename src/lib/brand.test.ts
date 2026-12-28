import { describe, expect, it } from 'vitest'
import { FLOW, FLOW_GLOW, FLOW_GLOW_HOVER, FLOW_GLYPH, FLOW_GLYPH_STOPS, FLOW_HOVER, FLOW_HOVER_STOPS, FLOW_STOPS, SHIPPED_GLYPH } from './brand'
// The .jb-flow-btn stylesheet half (same values, hover gating) is checked in tests/test_styles.py — vitest cannot read CSS from disk.
import { COLUMN_META, NEXT_SPRINT_SECTION } from './columns'
import { contrastRatio } from './tone'

const hexes = (css: string) => css.match(/#[0-9a-f]{6}/gi) ?? []

/** Hue in degrees (HSL), enough to tell blue from teal from green. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (d === 0) return 0
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

describe('the flow gradient', () => {
  it('keeps a white label at AA on every stop, at rest and on hover', () => {
    expect(hexes(FLOW)).toEqual([FLOW_STOPS.from, FLOW_STOPS.mid, FLOW_STOPS.to])
    expect(hexes(FLOW_HOVER)).toEqual([FLOW_HOVER_STOPS.from, FLOW_HOVER_STOPS.to])
    for (const c of hexes(FLOW)) expect(contrastRatio('#ffffff', c), c).toBeGreaterThanOrEqual(4.75)
    for (const c of hexes(FLOW_HOVER)) expect(contrastRatio('#ffffff', c), c).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps a white glyph at 3:1 on the icon-tile gradients', () => {
    expect(hexes(FLOW_GLYPH)).toEqual([FLOW_GLYPH_STOPS.from, FLOW_GLYPH_STOPS.mid, FLOW_GLYPH_STOPS.to])
    for (const c of [...hexes(FLOW_GLYPH), ...hexes(SHIPPED_GLYPH)]) expect(contrastRatio('#ffffff', c), c).toBeGreaterThanOrEqual(3)
  })

  it('sweeps In Progress → In Review → Up next — the gradient is the board’s own lane palette', () => {
    const lanes = [COLUMN_META.prog.accent, COLUMN_META.rev.accent, NEXT_SPRINT_SECTION.accent]
    expect(Object.values(FLOW_GLYPH_STOPS)).toEqual(lanes)
    const near = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
    Object.values(FLOW_STOPS).forEach((c, i) => expect(near(hue(c), hue(lanes[i])), c).toBeLessThan(10))
  })

  it('pops: every text stop is a saturated colour, never the muddy middle of a blue-to-green blend', () => {
    const saturation = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      return (max - min) / (1 - Math.abs(max + min - 1))
    }
    for (const c of Object.values(FLOW_STOPS)) expect(saturation(c), c).toBeGreaterThan(0.6)
  })

  it('glows in both end colours with a 1px top light, deeper on hover, and never washes over the label', () => {
    for (const glow of [FLOW_GLOW, FLOW_GLOW_HOVER]) {
      expect(glow).toMatch(/rgba\(47, 134, 255/)
      expect(glow).toMatch(/rgba\(236, 72, 153/)
      expect(glow).toMatch(/inset 0 1px 0/)
    }
    expect(FLOW).not.toMatch(/rgba\(255, ?255, ?255/)
    expect(FLOW_HOVER).not.toMatch(/rgba\(255, ?255, ?255/)
  })
})

describe('no stock look in the source', () => {
  const sources = import.meta.glob(['../**/*.tsx', '../**/*.css'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  const offending = (re: RegExp) => Object.keys(sources).filter((f) => re.test(sources[f]))

  it('reads the source tree', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20)
  })

  it('never paints the stock violet-to-blue "AI" gradient — primary surfaces use FLOW', () => {
    expect(offending(/linear-gradient\([^)]*#(6d5bd0|7c5cff|6d4ff0|2684ff|9333ea|6366f1)/i)).toEqual([])
  })

  it('keeps the empty board’s lines free of emoji tags', () => {
    const src = Object.entries(sources).find(([f]) => f.endsWith('board/FunEmptyBoard.tsx'))![1]
    const quips = src.slice(src.indexOf('const QUIPS = ['), src.indexOf(']', src.indexOf('const QUIPS = [')))
    expect(quips.length).toBeGreaterThan(100)
    expect(quips).not.toMatch(/\p{Extended_Pictographic}/u)
  })
})
