// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bundledDemoDump } from '../../demo/data'
import { DailyKit, htmlToText } from './DailyKit'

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
  it('opens on the stand-up, built from the board at once — no AI needed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const body = await render()
    expect(body.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Daily kit')
    expect(body.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Stand-up')
    expect(body.querySelector('[data-kit-facts]')?.textContent).toContain('Today’s focus')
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
    expect(document.querySelector('[data-kit-ai]')?.textContent).toContain('I moved DEMO-230 to review.')
    await act(async () => button('From the board').click())
    expect(document.querySelector('[data-kit-facts]')).toBeTruthy()
  })

  it('opens a ticket from its key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { ok: true, digests: {} })))
    const onOpen = vi.fn()
    await render({ onOpen })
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
