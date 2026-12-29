// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bundledDemoDump } from '../../demo/data'
import { DailyKit, htmlToText } from './DailyKit'
import { buildPulse, matchesFilter } from '../../lib/pulse'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement | null = null
let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  host = root = null
  vi.unstubAllGlobals()
})

const data = bundledDemoDump(Date.now())
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))))

async function render(props: Record<string, unknown> = {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root!.render(
      createElement(DailyKit, { open: true, onClose: () => {}, data, requiredApprovals: 2, onOpen: () => {}, ai: { available: true }, ...props }),
    )
  })
  await flush()
  return document.body
}
const button = (text: string | RegExp) =>
  [...document.querySelectorAll('button')].find((b) => (typeof text === 'string' ? b.textContent?.trim() === text : text.test(b.textContent ?? ''))) as HTMLButtonElement

describe('Daily kit', () => {
  it('opens on the tracker: every ticket, most in need first, built from the board at once — no AI needed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const body = await render()
    expect(body.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Daily kit')
    expect(body.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Tracker')
    const cards = [...body.querySelectorAll('[data-kit-tracker] [data-pulse]')]
    expect(cards.length).toBe(buildPulse(data, { requiredApprovals: 2 }).tickets.length)
    expect(body.querySelector('[data-kit-tracker] section')?.getAttribute('aria-label')).toMatch(/^Blocked: \d+$/)
    // DEMO-244 bounced back from QA: its card says so, and lists what to say, point by point
    const bounced = body.querySelector('[data-pulse="DEMO-244"]')!
    expect(bounced.textContent).toContain('went back once')
    expect([...bounced.querySelectorAll('[data-points] li')].length).toBeGreaterThan(1)
    // one card per row, nothing clamped
    expect(body.querySelector('[data-kit-tracker] .line-clamp-2, [data-kit-tracker] .line-clamp-3, [data-kit-tracker] .truncate')).toBeNull()
  })

  it('the window takes most of the screen, never all of it; a wide card with comments gives them a column of their own', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const body = await render()
    const panel = body.querySelector('[role="dialog"]') as HTMLElement
    // 88% of a desktop screen, so the board still shows on both sides; capped in rem so a larger text size widens it too
    expect(panel.className).toContain('lg:w-[88vw]')
    expect(panel.className).toContain('max-w-[92rem]')
    expect(panel.className).not.toMatch(/max-w-\[\d+px\]/)
    const cards = [...body.querySelectorAll('[data-kit-tracker] [data-pulse]')]
    const withComments = cards.find((c) => c.querySelector('[data-kit-comments]'))!
    expect(withComments).toBeTruthy()
    expect(withComments.querySelector('[data-columns]')?.getAttribute('data-columns')).toBe('3')
    // nothing to put in a third column → two
    const without = cards.find((c) => c.querySelector('[data-columns]') && !c.querySelector('[data-kit-comments]'))
    if (without) expect(without.querySelector('[data-columns]')?.getAttribute('data-columns')).toBe('2')
  })

  it('a pulse tile is a shortcut: the tracker, filtered to what it counts — and a second press clears it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const body = await render()
    const tile = [...body.querySelectorAll('[data-kit-pulse] button')].find((b) => b.textContent?.includes('Errors')) as HTMLButtonElement
    const n = Number(tile.textContent!.match(/\d+/)![0])
    expect(n).toBeGreaterThan(0)
    await act(async () => tile.click())
    expect(tile.getAttribute('aria-pressed')).toBe('true')
    // every matching ticket is shown — with the tickets connected to it, and nothing else
    const { threads } = buildPulse(data, { requiredApprovals: 2 })
    const keys = (th: (typeof threads)[number]) => [th.lead, ...th.linked.map((l) => l.pulse)]
    const expected = threads.filter((th) => keys(th).some((p) => matchesFilter(p, 'errors'))).flatMap((th) => keys(th).map((p) => p.key))
    const shown = [...body.querySelectorAll('[data-kit-tracker] [data-pulse]')].map((c) => c.getAttribute('data-pulse'))
    expect(shown).toEqual(expected)
    expect(threads.flatMap(keys).filter((p) => matchesFilter(p, 'errors')).length).toBe(n)
    await act(async () => tile.click())
    expect(body.querySelectorAll('[data-kit-tracker] [data-pulse]').length).toBe(buildPulse(data, { requiredApprovals: 2 }).tickets.length)
  })

  it('a card collapses to its header and opens again; Collapse all closes every card', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const body = await render()
    const card = () => body.querySelector('[data-pulse="DEMO-210"]')!
    expect(card().getAttribute('data-open')).toBe('true')
    await act(async () => (body.querySelector('[aria-label="Collapse DEMO-210"]') as HTMLButtonElement).click())
    expect(card().getAttribute('data-open')).toBe('false')
    await act(async () => (body.querySelector('[aria-label="Expand DEMO-210"]') as HTMLButtonElement).click())
    expect(card().getAttribute('data-open')).toBe('true')
    await act(async () => button('Collapse all').click())
    expect(body.querySelectorAll('[data-pulse][data-open="true"]').length).toBe(0)
    expect(button('Expand all')).toBeTruthy()
  })

  it('copies one ticket’s talking points', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await render()
    await act(async () => (document.querySelector('[aria-label="Copy the talking points for DEMO-210"]') as HTMLButtonElement).click())
    expect((writeText.mock.calls[0] as unknown as [string])[0]).toMatch(/^DEMO-210 [^\n]+\n- Blocked/)
  })

  it('the stand-up is one tab away, with its empty sections folded into "All clear"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const body = await render()
    await act(async () => button(/Stand-up/).click())
    expect(body.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Stand-up')
    expect(body.querySelector('[data-kit-facts]')?.textContent).toContain('Today’s focus')
  })

  it('sends the tracker to the AI as its own kind', async () => {
    const posts: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === 'POST') {
          posts.push(init.body as string)
          return json(202, { ok: true, job: { id: 'j1' } })
        }
        return json(200, { ok: true, digests: {} })
      }),
    )
    await render()
    await act(async () => button(/Write with AI/).click())
    const sent = JSON.parse(posts[0])
    expect(sent.kind).toBe('tracker')
    expect(sent.facts.sections.map((s: { title: string }) => s.title)).toContain('Blocked')
  })

  it('switches kits; release notes offer a period', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    await render()
    await act(async () => button(/Release notes/).click())
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Release notes')
    expect(button('30 days')).toBeTruthy()
    expect(document.querySelector('[data-kit-facts]')?.textContent).toContain('New and improved')
  })

  it('copies the kit as plain text', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await render()
    await act(async () => button(/Stand-up/).click())
    await act(async () => button('Copy').click())
    expect(writeText).toHaveBeenCalledTimes(1)
    expect((writeText.mock.calls[0] as unknown as [string])[0]).toMatch(/^Stand-up — Since /)
    expect(button('Copied')).toBeTruthy()
  })

  it('says why the AI cannot write, instead of failing silently', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    await render({ ai: { available: false, reason: 'AI is switched off — turn it on in Preferences → Features → AI.' } })
    await act(async () => button(/Write with AI/).click())
    expect(document.body.textContent).toContain('AI is switched off — turn it on in Preferences')
  })

  it('posts the same facts the panel shows to the AI intern', async () => {
    const calls: Array<{ url: string; body?: string }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), body: init?.body as string | undefined })
        if (init?.method === 'POST') return json(202, { ok: true, job: { id: 'j1' } })
        return json(200, { ok: true, digests: {} })
      }),
    )
    await render()
    await act(async () => button(/Stand-up/).click())
    await act(async () => button(/Write with AI/).click())
    const post = calls.find((c) => c.body)
    expect(post?.url).toBe('/api/digests')
    const sent = JSON.parse(post!.body!)
    expect(sent.kind).toBe('standup')
    expect(sent.facts.sections.map((s: { title: string }) => s.title)).toContain('Today’s focus')
    expect(button(/Queued…|Writing…/)).toBeTruthy()
  })

  it('shows a finished AI write-up, and the board version one click away', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        json(200, {
          ok: true,
          digests: { standup: { state: 'done', html: '<p><b>Yesterday:</b> I moved DEMO-230 to review.</p>', generatedAt: new Date().toISOString(), generator: 'cloud · cursor · composer-2.5', factsDate: new Date().toISOString().slice(0, 10) } },
        }),
      ),
    )
    await render()
    await act(async () => button(/Stand-up/).click())
    const ai = document.querySelector('[data-kit-ai]') as HTMLElement
    expect(ai.textContent).toContain('I moved DEMO-230 to review.')
    expect(ai.textContent).toContain('AI write-up · Stand-up')
    // a card the panel's width, like the board's sections — not a narrow column centred in the window
    expect(ai.className).not.toMatch(/mx-auto|max-w-/)
    expect(ai.className).toContain('rounded-2xl')
    await act(async () => button('From the board').click())
    expect(document.querySelector('[data-kit-facts]')).toBeTruthy()
  })

  it('opens a ticket from its key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const onOpen = vi.fn()
    await render({ onOpen })
    await act(async () => button(/Stand-up/).click())
    const key = document.querySelector('[data-kit-facts] li button') as HTMLButtonElement
    expect(key, 'a ticket key in the stand-up').toBeTruthy()
    await act(async () => key.click())
    expect(onOpen).toHaveBeenCalledWith(key.textContent)
  })
})

describe('htmlToText — what Copy puts on the clipboard for an AI write-up', () => {
  it('keeps paragraphs and bullets readable', () => {
    expect(htmlToText('<p><b>Yesterday:</b> merged &amp; shipped</p><ul><li>One</li><li>Two</li></ul>')).toBe('Yesterday: merged & shipped\n\n- One\n- Two\n')
  })
})
