// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '../../lib/settings'
import { SettingsPanel } from './Settings'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * The cloud key row once said "CURSOR_API_KEY missing" whenever the model list failed to load — the AI intern was slow to
 * answer (it waited on Cursor's catalog) and the browser gave up first, although the key was saved and working. A failed
 * request says nothing about the key: only the worker's own answer may say it is missing.
 */
let host: HTMLDivElement | null = null
let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  host = root = null
  vi.unstubAllGlobals()
})

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const CURSOR_LIST = {
  ok: true,
  costlyOutputUsd: 15,
  cursor: {
    configured: true,
    error: null,
    models: [
      {
        id: 'composer-2.5',
        label: 'Composer 2.5',
        provider: 'Cursor',
        price: { input: 0.5, cacheWrite: null, cacheRead: 0.2, output: 2.5 },
        costly: false,
        efforts: ['low', 'medium', 'high', 'auto'],
        goodFor: 'Code-aware briefs and PR notes',
        watchOut: 'Plain business prose',
      },
    ],
    info: { costly: 0, costlyUsd: 15, problems: [] },
  },
  claude: { configured: false, error: 'Add ANTHROPIC_API_KEY in API keys', models: [] },
  gemini: { configured: false, error: 'Add GEMINI_API_KEY in API keys', models: [] },
}

/** Answers /api/cloud-models from `answers` in turn; everything else is a quiet 404. */
function stubFetch(answers: Array<() => Response | Promise<Response>>) {
  let n = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (String(url).includes('/api/cloud-models')) return answers[Math.min(n++, answers.length - 1)]()
      return json(404, {})
    }),
  )
}

async function render() {
  const settings: Settings = { ...DEFAULT_SETTINGS, aiEnabled: true, aiBackend: 'cloud', aiCloudProvider: 'cursor', aiCloudModel: 'composer-2.5', aiLevel: 'moderate' }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root!.render(createElement(SettingsPanel, { open: true, settings, onChange: () => {}, onClose: () => {}, aiLevelSynced: true, aiStatus: null }))
  })
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
  return document.body.textContent ?? ''
}

describe('Preferences → AI → Cloud: the key row', () => {
  it('does not call a key missing when the model list could not be loaded — it says why and offers Retry', async () => {
    stubFetch([() => json(503, { ok: false, down: true, error: 'AI intern unreachable' }), () => json(200, CURSOR_LIST)])
    const text = await render()
    expect(text).not.toContain('CURSOR_API_KEY missing')
    expect(text).not.toContain('No key yet')
    expect(text).toContain('Model list not loaded')
    expect(text).toContain('AI intern unreachable')
    const retry = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Retry') as HTMLButtonElement
    expect(retry, 'a Retry button').toBeTruthy()
    await act(async () => {
      retry.click()
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(document.body.textContent).toContain('CURSOR_API_KEY found')
  })

  it('names a timeout as a timeout', async () => {
    stubFetch([() => Promise.reject(new DOMException('signal timed out', 'TimeoutError'))])
    const text = await render()
    expect(text).toContain('the AI intern took too long to answer')
    expect(text).not.toContain('CURSOR_API_KEY missing')
  })

  it('says what the chosen model is good for and where it falls short', async () => {
    stubFetch([() => json(200, CURSOR_LIST)])
    await render()
    const fit = document.querySelector('[data-model-fit]') as HTMLElement
    expect(fit.textContent).toContain('Good for')
    expect(fit.textContent).toContain('Code-aware briefs and PR notes')
    expect(fit.textContent).toContain('Watch out')
    expect(fit.getAttribute('title')).toContain('Watch out: Plain business prose')
  })

  it('still says the key is missing when the worker says so', async () => {
    stubFetch([() => json(200, { ...CURSOR_LIST, cursor: { configured: false, error: 'Add CURSOR_API_KEY in API keys', models: [] } })])
    const text = await render()
    expect(text).toContain('CURSOR_API_KEY missing')
    expect(text).not.toContain('Retry')
  })
})
