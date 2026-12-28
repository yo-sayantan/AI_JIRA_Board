import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLOUD_MODELS_TIMEOUT_MS,
  FETCH_TIMEOUT_MS,
  fetchWithTimeout,
  getCloudModels,
  getDataDump,
  getServerSettings,
  guideUrl,
  saveServerSettings,
  setDemoMode,
  startReportGeneration,
} from './runner'
import { DEFAULT_SETTINGS, serverSettingsOf } from './settings'

const SERVER = serverSettingsOf(DEFAULT_SETTINGS)

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  setDemoMode(false)
  vi.unstubAllGlobals()
})

describe('fetchWithTimeout', () => {
  it('gives every request a deadline, and keeps a caller’s own signal', async () => {
    fetchMock.mockResolvedValue(json({}))
    await fetchWithTimeout('/x')
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal)
    const own = new AbortController().signal
    await fetchWithTimeout('/y', { signal: own })
    expect((fetchMock.mock.calls[1][1] as RequestInit).signal).toBe(own)
  })

  it('waits longer for the cloud model list than for any other request (the server proxy waits 15 s)', () => {
    expect(CLOUD_MODELS_TIMEOUT_MS).toBeGreaterThan(15_000)
    expect(CLOUD_MODELS_TIMEOUT_MS).toBeGreaterThan(FETCH_TIMEOUT_MS)
  })
})

describe('getCloudModels — a list that could not be read is never "key missing"', () => {
  it('returns the worker’s answer as is', async () => {
    const answer = { ok: true, cursor: { configured: true, models: [] } }
    fetchMock.mockResolvedValue(json(answer))
    expect(await getCloudModels()).toEqual(answer)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/cloud-models')
    expect((fetchMock.mock.calls[0][1] as RequestInit).cache).toBe('no-store')
  })

  it('passes on the proxy’s own reason with the status', async () => {
    fetchMock.mockResolvedValue(json({ error: 'AI intern is starting' }, 503))
    expect(await getCloudModels()).toEqual({ ok: false, error: 'AI intern is starting (HTTP 503)' })
  })

  it('says only the status when the error body is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502 }))
    expect(await getCloudModels()).toEqual({ ok: false, error: 'the AI intern answered HTTP 502' })
  })

  it('names a timeout as a timeout, and anything else as unreachable', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('slow', 'TimeoutError'))
    expect((await getCloudModels())?.error).toBe('the AI intern took too long to answer')
    fetchMock.mockRejectedValueOnce(new DOMException('gone', 'AbortError'))
    expect((await getCloudModels())?.error).toBe('the AI intern took too long to answer')
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    const down = await getCloudModels()
    expect(down?.error).toBe('the AI intern is unreachable')
    expect(down?.error).not.toMatch(/missing|key/i)
  })
})

describe('Demo mode never reaches the server', () => {
  it('refuses report generation and the data dump without a request', async () => {
    setDemoMode(true)
    expect(await startReportGeneration('DEMO-1')).toBeNull()
    expect(await getDataDump()).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('startReportGeneration', () => {
  it('posts the key (encoded), reports a full queue, and swallows failures', async () => {
    fetchMock.mockResolvedValueOnce(json({ ok: true, queued: 1 }, 202))
    expect(await startReportGeneration('A B/1')).toEqual({ ok: true, queued: 1 })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/report?key=A%20B%2F1')
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe('POST')
    fetchMock.mockResolvedValueOnce(json({}, 429))
    expect(await startReportGeneration('K-1')).toEqual({ ok: false, queueFull: true })
    fetchMock.mockResolvedValueOnce(json({}, 500))
    expect(await startReportGeneration('K-1')).toBeNull()
    fetchMock.mockRejectedValueOnce(new TypeError('down'))
    expect(await startReportGeneration('K-1')).toBeNull()
  })
})

describe('getDataDump', () => {
  it('takes only a dump with a tickets list', async () => {
    fetchMock.mockResolvedValueOnce(json({ tickets: [], generatedAt: 'x' }))
    expect(await getDataDump()).toEqual({ tickets: [], generatedAt: 'x' })
    fetchMock.mockResolvedValueOnce(json({ nope: true }))
    expect(await getDataDump()).toBeNull()
    fetchMock.mockResolvedValueOnce(json({}, 404))
    expect(await getDataDump()).toBeNull()
    fetchMock.mockRejectedValueOnce(new TypeError('down'))
    expect(await getDataDump()).toBeNull()
  })
})

describe('server settings', () => {
  it('reads the settings slice, or null', async () => {
    fetchMock.mockResolvedValueOnce(json({ settings: { aiLevel: 'low' } }))
    expect(await getServerSettings()).toEqual({ aiLevel: 'low' })
    fetchMock.mockResolvedValueOnce(json({}))
    expect(await getServerSettings()).toBeNull()
    fetchMock.mockResolvedValueOnce(json({}, 500))
    expect(await getServerSettings()).toBeNull()
    fetchMock.mockRejectedValueOnce(new TypeError('down'))
    expect(await getServerSettings()).toBeNull()
  })

  it('saves as JSON and reports what happened to the AI-Ollama container', async () => {
    for (const ollama of ['starting', 'stopping', 'no-models'] as const) {
      fetchMock.mockResolvedValueOnce(json({ ollama }))
      expect(await saveServerSettings(SERVER)).toBe(ollama)
    }
    const init = fetchMock.mock.calls[0][1] as RequestInit
    expect(JSON.parse(init.body as string)).toEqual(SERVER)
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    fetchMock.mockResolvedValueOnce(json({ ollama: 'something else' }))
    expect(await saveServerSettings(SERVER)).toBe('unchanged')
    fetchMock.mockResolvedValueOnce(new Response('not json', { status: 200 }))
    expect(await saveServerSettings(SERVER)).toBe('unchanged')
    fetchMock.mockResolvedValueOnce(json({}, 500))
    expect(await saveServerSettings(SERVER)).toBeNull()
    fetchMock.mockRejectedValueOnce(new TypeError('down'))
    expect(await saveServerSettings(SERVER)).toBeNull()
  })
})

describe('guideUrl', () => {
  it('points off the server root when served, and to the sibling help/ folder from disk', () => {
    vi.stubGlobal('location', { protocol: 'http:' })
    expect(guideUrl()).toBe('/help/00-start-here.html')
    expect(guideUrl('cloudPrices')).toBe('/help/07-ai-cloud-models-and-prices.html#ai-cloud-prices')
    vi.stubGlobal('location', { protocol: 'file:' })
    expect(guideUrl('modelFiles')).toBe('../help/06-ai-local-models.html#ai-model-files')
  })
})
