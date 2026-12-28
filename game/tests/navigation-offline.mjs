import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const entries = [
  ['bookshop/index.html', false],
  ['潮汐书局.html', false],
  ['pharmacy/index.html', true],
  ['药屋少女的呢喃·月下寻籽.html', true],
]
const scenarios = ['default', 'ts', 'blood', 'missing', 'null', 'denied', 'compile', 'timeout', 'route', 'slide', 'overflow']
const saveKey = 'folio.game.rpg.1'
const build = new URL('../build/', import.meta.url)

// Restrict the browser API only. Every successful call goes to the shipped Wasm.
function instrument(scenario) {
  const stats = window.navProbe = { loads: 0, routes: 0, slides: 0, retries: 0, error: null }
  if (scenario === 'denied') {
    Object.defineProperty(window, 'WebAssembly', {
      get() { throw new DOMException('WebAssembly disabled by host', 'SecurityError') },
    })
    return
  }
  if (scenario === 'missing' || scenario === 'null') {
    Object.defineProperty(window, 'WebAssembly', { value: scenario === 'null' ? null : undefined })
    return
  }
  const instantiate = WebAssembly.instantiate.bind(WebAssembly)
  let armed = false
  if (['route', 'overflow', 'walkable'].includes(scenario)) addEventListener('click', () => { armed = true }, { capture: true, once: true })
  if (scenario === 'slide') addEventListener('keydown', e => { if (e.code === 'KeyD') armed = true })
  WebAssembly.instantiate = async (bytes, ...rest) => {
    stats.loads++
    if (scenario === 'compile') {
      // A truncated header makes Chrome's own compiler reject the module.
      try { return await instantiate(new Uint8Array([0, 97, 115, 109]), ...rest) }
      catch (error) { stats.error = error.name; throw error }
    }
    const result = await instantiate(bytes, ...rest)
    if (scenario === 'timeout') await new Promise(resolve => { window.finishLoading = resolve })
    const exports = { ...result.instance.exports }
    for (const op of ['route', 'slide', 'walkable']) {
      const name = 'nav_' + op
      const original = exports[name]
      exports[name] = (...args) => {
        if (stats.error) stats.retries++
        if (op !== 'walkable') stats[op + 's']++
        if (armed && scenario === 'overflow' && op === 'route') {
          stats.error = 'heap full'
          return -1
        }
        if (armed && scenario === op && (op !== 'slide' || args[4] > 0)) {
          armed = false
          // (module (func (export "trap") unreachable)) produces a real RuntimeError.
          const module = new WebAssembly.Module(new Uint8Array([
            0,97,115,109,1,0,0,0,1,4,1,96,0,0,3,2,1,0,
            7,8,1,4,116,114,97,112,0,0,10,5,1,3,0,0,11,
          ]))
          try { new WebAssembly.Instance(module).exports.trap() }
          catch (error) {
            stats.error = error.name
            if (op === 'slide' && document.body.dataset.map === 'library') {
              // No second key frame may be needed to recover the first displacement.
              const expectedX = Math.round(args[2] + args[4])
              queueMicrotask(() => { stats.firstStep = [expectedX, Number(document.body.dataset.x)] })
            }
            throw error
          }
        }
        return original(...args)
      }
    }
    const instance = new Proxy(result.instance, {
      get(target, key) { return key === 'exports' ? exports : Reflect.get(target, key, target) },
    })
    return { ...result, instance }
  }
}

async function verifyEngine(page, engine, reason) {
  const state = await page.evaluate(() => ({
    online: navigator.onLine, engine: document.body.dataset.navEngine,
    reason: document.body.getAttribute('data-nav-fallback'), ...window.navProbe,
  }))
  assert.equal(state.online, false)
  assert.equal(state.engine, engine)
  if (reason) assert.match(state.reason, reason)
  else assert.equal(state.reason, null)
  return state
}

async function walkRight(page) {
  const start = Number(await page.getAttribute('body', 'data-x'))
  await page.keyboard.down('KeyD')
  try { await page.waitForFunction(x => Number(document.body.dataset.x) > x + 5, start) }
  finally { await page.keyboard.up('KeyD') }
}

async function travel(page, destination) {
  await page.locator('button[data-spot="' + (destination === 'library' ? 'exit' : destination) + '"]').click()
  await page.locator('body[data-map="' + destination + '"]').waitFor({ state: 'attached' })
}

async function meetDog(page) {
  const hint = page.locator('#tip:visible, #where:visible').first()
  await hint.click()
  await page.locator('body[data-stage=borrow]').waitFor({ state: 'attached' })
}

async function checkBookmark(page, url) {
  const saved = await page.evaluate(key => localStorage.getItem(key), saveKey)
  assert.equal(JSON.parse(saved).map, 'harbor')
  url.searchParams.set('preview', 'page7')
  await page.goto(url.href)
  for (let visit = 0; visit < 2; visit++) {
    if (visit) await page.reload()
    await page.locator('body[data-map=library][data-moon=seed] #hall #guide').waitFor()
    assert.match(await page.locator('#area').innerText(), /刷新重玩/)
    await verifyEngine(page, 'blood')
    await walkRight(page)
    assert.equal(await page.evaluate(key => localStorage.getItem(key), saveKey), saved)
  }
  url.search = '?nav=ts'
  await page.goto(url.href)
  await page.locator('body[data-map=harbor][data-x="768"][data-y="658"] #hall #guide').waitFor()
  assert.equal((await verifyEngine(page, 'ts')).loads, 0)
}

async function run(browser, file, court, scenario) {
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 850 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(15000)
  const url = new URL(file, build)
  const folder = file.includes('/') ? new URL('.', url).pathname : null
  const issues = [], warnings = []
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => {
    if (m.type() === 'error') issues.push(m.text().slice(0, 200))
    if (m.type() === 'warning' && m.text().startsWith('[navigation]')) warnings.push(m.text())
  })
  page.on('request', r => {
    if (/^https?:/.test(r.url())) issues.push(r.url().slice(0, 180))
    if (!r.url().startsWith('file:')) return
    const path = new URL(r.url()).pathname
    if (folder ? !path.startsWith(folder) : path !== url.pathname) issues.push('Outside offline package: ' + path)
  })
  page.on('requestfailed', r => issues.push(r.url().slice(0, 180) + ' ' + r.failure()?.errorText))
  page.on('websocket', socket => issues.push(socket.url()))
  const ts = scenario === 'ts'
  if (ts || scenario === 'blood') url.searchParams.set('nav', scenario)
  const startup = { missing: /^unsupported$/, null: /^unsupported$/, denied: /^init$/, compile: /^init$/, timeout: /^timeout$/ }[scenario]
  const runtime = ['route', 'slide', 'overflow', 'walkable'].includes(scenario)
  try {
    await page.addInitScript(instrument, scenario)
    await page.goto(url.href)
    await page.locator(court ? 'body[data-stage=meet][data-x] #world canvas' : 'body[data-map=library][data-x] #world canvas').waitFor()
    await verifyEngine(page, ts || startup ? 'ts' : 'blood', startup)
    if (scenario === 'timeout') await page.evaluate(() => window.finishLoading())
    if (scenario !== 'route') await walkRight(page)
    if (court) await meetDog(page)
    else await travel(page, 'harbor')
    if (scenario === 'route') await walkRight(page)
    if (!court && runtime) await travel(page, 'library')
    const state = await verifyEngine(page, ts || startup || runtime ? 'ts' : 'blood', runtime ? /^runtime$/ : startup)
    assert.equal(state.loads, ts || ['missing', 'null', 'denied'].includes(scenario) ? 0 : 1)
    assert.equal(state.error, scenario === 'overflow' ? 'heap full' : runtime ? 'RuntimeError' : scenario === 'compile' ? 'CompileError' : null)
    assert.equal(state.retries, 0)
    if (scenario === 'slide' && !court) {
      assert.ok(state.firstStep)
      assert.equal(state.firstStep[1], state.firstStep[0])
    }
    if (scenario === 'blood') {
      assert.ok(state.routes && state.slides)
      if (!court) {
        await travel(page, 'library')
        await travel(page, 'alley')
        await travel(page, 'library')
        await travel(page, 'pharmacy')
        await meetDog(page)
        await page.locator('#court #back').click()
        await page.locator('body[data-map=library] #hall #guide').waitFor()
        await travel(page, 'harbor')
        await verifyEngine(page, 'blood')
        await checkBookmark(page, url)
      }
    }
    assert.equal(warnings.length, runtime || startup ? 1 : 0)
    assert.deepEqual(issues, [])
    return { file, scenario, ...state, warnings, issues }
  } catch (error) {
    console.error(file, scenario, issues, warnings, await page.evaluate(() => ({ ...document.body?.dataset, ...window.navProbe })))
    throw error
  } finally { await page.close() }
}

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const results = []
try {
  for (const [file, court] of entries) {
    // The RPG rechecks each path step via nav_walkable. The standalone
    // courtyard performs those checks inside nav_slide instead.
    for (const scenario of court ? scenarios : [...scenarios, 'walkable']) {
      results.push(await run(browser, file, court, scenario))
      console.log('OK offline', file, scenario)
    }
  }
  await writeFile(new URL('navigation-offline.json', build), JSON.stringify({ chrome: browser.version(), results }, null, 2) + '\n')
} finally { await browser.close() }
