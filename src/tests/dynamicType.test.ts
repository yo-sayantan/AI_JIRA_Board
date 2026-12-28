import { describe, expect, it } from 'vitest'

// The board's text follows the browser's default font size (WCAG 1.4.4 Resize text; Apple's Dynamic Type): every
// font size and line height is in rem, so raising the browser's text size grows the whole board. A px size ignores
// that setting. The PDF deck is the one exception — print slides are paper, sized on purpose.
const DECK = /\/reports\/PrReportPrint\.tsx$/

const sources = import.meta.glob(['../**/*.tsx', '../**/*.ts', '!../**/*.test.ts', '!../**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>
const source = (suffix: string) => {
  const file = Object.keys(sources).find((f) => f.endsWith(suffix))
  if (!file) throw new Error(`${suffix} is not in the scanned tree`)
  return sources[file]
}

/** Every `text-[Npx]` / `leading-[Npx]` class outside the deck, with the rem it should be (px / 16). */
function pxTypeClasses(): string[] {
  const found: string[] = []
  for (const [file, text] of Object.entries(sources)) {
    if (DECK.test(file)) continue
    for (const m of text.matchAll(/\b(text|leading)-\[(\d+(?:\.\d+)?)px\]/g)) {
      found.push(`${file}: ${m[0]} → ${m[1]}-[${Number(m[2]) / 16}rem]`)
    }
  }
  return found
}

describe('text follows the browser’s text size', () => {
  it('reads the source tree, deck included', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(40)
    expect(Object.keys(sources).some((f) => DECK.test(f))).toBe(true)
  })

  it('sizes no text in px outside the PDF deck — font sizes and line heights are rem (px / 16)', () => {
    expect(pxTypeClasses()).toEqual([])
  })

  it('sizes the list rails in rem, so a larger text size widens the columns instead of spilling out of them', () => {
    // Measured at 125% / 150% text: the date, env chip, key, assignee and status no longer fit px columns.
    for (const file of ['/completed/Completed.tsx', '/raised/Raised.tsx']) {
      const rail = source(file).match(/const RAIL = \{([^}]*)\}/)
      expect(rail, file).not.toBeNull()
      const values = rail![1].split(',').map((kv) => kv.split(':')[1].trim())
      expect(values.length, file).toBeGreaterThanOrEqual(4)
      for (const v of values) expect(v, `${file} RAIL`).toMatch(/^'\d+(?:\.\d+)?rem'$/)
      // The key column every title starts after holds text too.
      expect(source(file), file).toMatch(/w-\[6\.5rem\] shrink-0 whitespace-nowrap font-mono/)
    }
  })

  it('keeps fixed-width labels that hold text in rem: the taken pills and the Refresh button', () => {
    expect(source('/completed/TakenBanner.tsx')).not.toMatch(/\bw-\[\d+(?:\.\d+)?px\]/)
    // overflow-hidden on a px width would cut "128/128 · 100%" off at 150% text.
    expect(source('/header/Header.tsx')).toMatch(/jb-flow-btn relative inline-flex h-9 w-\[10\.5rem\]/)
  })

  // The stylesheet half (ticket prose, `.prose-mini`) is pinned in tests/test_styles.py — vitest cannot read CSS as text.
})
