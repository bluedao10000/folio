import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

test('Ops previews never count toward campaign visits or roleplay metrics, even with a previous visitor ID', async t => {
  const vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), configFile: false,
    server: { middlewareMode: true, ws: false, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
  })
  t.after(() => vite.close())
  const { packHeaders, roleplayMetricHeaders, recordLanding } = await vite.ssrLoadModule('/src/features/analytics/pack.ts')
  const storage = new Map()
  const consent = new Map()
  const pack = crypto.randomUUID()
  const url = new URL('https://www.codeiy.com/work/pharmacy?chapter=episode-12&roleCharacter=jinshi&roleScene=garden')
  const path = 'roleplay/pharmacy/episode-12/sessions/session-1'
  const calls = []
  t.mock.method(globalThis, 'fetch', async (target, options) => {
    calls.push({ target, visit: options.headers['X-Pack-Visit'] })
    return new Response(null, { status: 204 })
  })
  for (const [key, value] of Object.entries({
    window: {}, location: url, navigator: { userAgent: 'Mobile Safari' },
    sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
    localStorage: { getItem: k => consent.get(k) ?? null },
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else delete globalThis[key]
    })
  }

  function assertExcluded() {
    const count = calls.length
    recordLanding()
    assert.equal(calls.length, count)
    assert.deepEqual(packHeaders(path), {})
    assert.deepEqual(roleplayMetricHeaders(path), {})
    assert.deepEqual(roleplayMetricHeaders('verify'), {})
  }

  url.searchParams.set('ops_preview', '1')
  assertExcluded()
  assert.deepEqual(packHeaders('verify'), { 'X-Pack-Opt-Out': '1' })
  const previewPath = url.pathname + url.search
  url.pathname = '/login'
  url.search = new URLSearchParams({ returnTo: previewPath + '#episode-roleplay' }).toString()
  assertExcluded()
  assert.deepEqual(packHeaders('verify'), { 'X-Pack-Opt-Out': '1' })
  url.search = new URLSearchParams({ returnTo: '/work/pharmacy?chapter=episode-12' }).toString()
  assert.deepEqual(packHeaders('verify'), {})
  assert.deepEqual(roleplayMetricHeaders('verify'), { 'X-Roleplay-Metrics': '1' })
  url.href = new URL(previewPath, url.origin).href
  url.searchParams.set('utm_content', pack)
  assertExcluded()
  assert.equal(storage.size, 0)
  url.searchParams.delete('ops_preview')
  recordLanding()
  const visit = pack + '/' + storage.get('folio.pack.' + pack)
  assert.deepEqual(calls, [{ target: '/reader-auth/pack/visit', visit }])
  assert.deepEqual(packHeaders(path), { 'X-Pack-Visit': visit })
  assert.deepEqual(packHeaders('roleplay/pharmacy/episode-11/sessions/session-1'), {})
  assert.deepEqual(roleplayMetricHeaders(path), { 'X-Roleplay-Metrics': '1' })
  assert.deepEqual(roleplayMetricHeaders('verify'), { 'X-Roleplay-Metrics': '1' })
  assert.deepEqual(roleplayMetricHeaders('roleplay/pharmacy/episode-12/status'), {})

  url.searchParams.set('ops_preview', '1')
  assertExcluded()
  url.searchParams.delete('ops_preview')
  consent.set('folio.analytics.consent', 'off')
  assertExcluded()
  consent.set('folio.baidu.enabled', '1')
  assert.deepEqual(roleplayMetricHeaders(path), { 'X-Roleplay-Metrics': '1' })
  consent.clear()
  consent.set('folio.baidu.enabled', '0')
  assertExcluded()
  consent.clear()
  url.searchParams.delete('utm_content')
  assert.deepEqual(packHeaders(path), {})
  assert.deepEqual(roleplayMetricHeaders(path), { 'X-Roleplay-Metrics': '1' })
})
