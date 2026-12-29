// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '../../lib/settings'
import { SettingsPanel } from './Settings'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * A model marked host / Metal in ai-intern/models.json used to download to Ollama.app even with "Host Ollama · Metal"
 * unticked, while every job (and the installed-model list) kept going to the AI-Ollama container: the model landed
 * where nothing asks for it and stayed "not downloaded". The download must go where the jobs go, and say where.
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

/** Records every pull request's body; the model list is unreachable, so the bundled catalog is shown. */
function stubFetch() {
  const pulls: Array<{ model: string; useHostOllama: boolean }> = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url) === '/api/ai-models/pull') {
        pulls.push(JSON.parse(String(init?.body)))
        return json(200, { ok: true })
      }
      return json(404, {})
    }),
  )
  return pulls
}

async function render(useHost: boolean) {
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    aiEnabled: true,
    aiBackend: 'local',
    showLocalModels: true,
    aiLocalModel: 'llama3.3:70b', // fits: host
    aiUseHostOllama: useHost,
  }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root!.render(createElement(SettingsPanel, { open: true, settings, onChange: () => {}, onClose: () => {}, aiLevelSynced: true, aiStatus: null }))
  })
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0))
  })
}

async function download() {
  const button = document.querySelector('button[aria-label^="Download Llama 3.3 70B"]') as HTMLButtonElement | null
  expect(button, 'the Download button').toBeTruthy()
  const label = button!.getAttribute('aria-label')
  await act(async () => {
    button!.click()
    await new Promise((r) => setTimeout(r, 0))
  })
  return label
}

describe('Preferences → AI → Local: downloading a model', () => {
  it('a host-sized model downloads to the container while Host Ollama is off — where the jobs run — and says so', async () => {
    const pulls = stubFetch()
    await render(false)
    expect(document.body.textContent).toContain('Meant for Host Ollama · Metal')
    expect(await download()).toBe('Download Llama 3.3 70B to the AI-Ollama container')
    expect(pulls).toEqual([{ model: 'llama3.3:70b', useHostOllama: false }])
  })

  it('goes to Ollama.app on this Mac when Host Ollama is on', async () => {
    const pulls = stubFetch()
    await render(true)
    expect(document.body.textContent).not.toContain('Meant for Host Ollama · Metal')
    expect(await download()).toBe('Download Llama 3.3 70B to Ollama.app on this Mac')
    expect(pulls).toEqual([{ model: 'llama3.3:70b', useHostOllama: true }])
  })
})
