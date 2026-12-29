import { describe, expect, it } from 'vitest'
import { ERROR_CODES, RETRY_AFTER, allowedMethods, json, moveStatus } from './http.mjs'

/** A response stand-in that records what json() wrote. */
function fakeRes() {
  const res = { status: 0, headers: {}, body: '' }
  res.writeHead = (status, headers) => { res.status = status; res.headers = headers; return res }
  res.end = (body) => { res.body = body; return res }
  return res
}

describe('json() — error bodies carry a code, busy answers say when to retry', () => {
  it('adds a stable code to every error body, keeping the human message and any code the route chose', () => {
    const r = fakeRes()
    json(r, 404, { ok: false, error: 'not found' })
    expect(JSON.parse(r.body)).toEqual({ ok: false, error: 'not found', code: 'not_found' })
    const own = fakeRes()
    json(own, 409, { ok: false, error: 'refused', code: 'move_blocked' })
    expect(JSON.parse(own.body).code).toBe('move_blocked')
    for (const status of Object.keys(ERROR_CODES)) expect(ERROR_CODES[status]).toMatch(/^[a-z_]+$/)
  })

  it('leaves success bodies alone', () => {
    const r = fakeRes()
    json(r, 202, { ok: true, queued: true })
    expect(JSON.parse(r.body)).toEqual({ ok: true, queued: true })
    expect(r.headers['Retry-After']).toBeUndefined()
  })

  it('sends Retry-After on 429 and 503, and keeps the security and no-store headers', () => {
    for (const status of [429, 503]) {
      const r = fakeRes()
      json(r, status, { ok: false, error: 'busy' })
      expect(r.headers['Retry-After']).toBe(String(RETRY_AFTER[status]))
      expect(r.headers['Cache-Control']).toBe('no-store')
      expect(r.headers['X-Content-Type-Options']).toBe('nosniff')
    }
  })

  it('passes extra headers through (a 405 names what IS allowed)', () => {
    const r = fakeRes()
    json(r, 405, { ok: false, error: 'method not allowed' }, { Allow: 'POST' })
    expect(r.headers.Allow).toBe('POST')
    expect(JSON.parse(r.body).code).toBe('method_not_allowed')
  })
})

describe('allowedMethods — 405 + Allow instead of 404 for a known path', () => {
  const routes = ['POST /api/run-intern', 'GET /api/settings', 'POST /api/settings', 'GET /api/reports']
  it('lists every verb the path answers, HEAD riding on GET', () => {
    expect(allowedMethods(routes, '/api/run-intern')).toEqual(['POST'])
    expect(allowedMethods(routes, '/api/settings')).toEqual(['GET', 'POST', 'HEAD'])
  })
  it('is empty for a path the API does not have (that stays a 404)', () => {
    expect(allowedMethods(routes, '/api/nope')).toEqual([])
    expect(allowedMethods(routes, '/api/run-intern/extra')).toEqual([])
  })
})

describe('moveStatus — a refused or failed move is not a 200', () => {
  it('maps moved / blocked / busy / Jira failure to 200 / 409 / 409 / 502 with a code', () => {
    expect(moveStatus({ ok: true, moved: true })).toEqual({ status: 200 })
    expect(moveStatus({ ok: true, moved: false })).toEqual({ status: 200 })
    expect(moveStatus({ ok: false, blocked: true, reason: 'No PR yet' })).toEqual({ status: 409, code: 'move_blocked' })
    expect(moveStatus({ ok: false, busy: true, error: 'already being moved' })).toEqual({ status: 409, code: 'move_in_progress' })
    expect(moveStatus({ ok: false, error: 'Jira offers no transition' })).toEqual({ status: 502, code: 'upstream_error' })
  })
})
