// Exercise the regular campaign, including the route that skips the request.
// Set MIO_PAGE to the original index.html to reproduce the same assertions on A.
import { strict as assert } from 'node:assert'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { openGame } from './navigation-page.mjs'
import { bindLedger, visitNightSpot } from './rpg-night.mjs'

const engine = process.env.FOLIO_TEST_NAV || 'blood'
const url = process.env.MIO_PAGE ? pathToFileURL(resolve(process.env.MIO_PAGE)) : new URL('../build/bookshop/index.html', import.meta.url)
const dir = resolve(process.env.MIO_OUT || 'build/mio-memory', engine)
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const issues = [], visits = []
const report = { engine, browser: browser.version(), visits, issues }
const desktop = { width: 1366, height: 850 }
const phone = { width: 390, height: 844 }

async function run(route) {
  const first = route === 'pickup'
  const preview = route === 'loan' || route === 'keep'
  const touch = first || route === 'keep'
  const page = await browser.newPage({ viewport: desktop, offline: true, hasTouch: touch, isMobile: touch })
  page.setDefaultTimeout(12000)
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => { if (m.type() === 'error') issues.push(m.text()) })
  page.on('request', r => { if (/^https?:/.test(r.url())) issues.push(r.url()) })
  page.on('requestfailed', r => issues.push(r.url() + ' ' + r.failure()?.errorText))
  const act = selector => touch ? page.locator(selector).tap() : page.locator(selector).click()
  const talk = page.locator('#talk[open]')
  const close = async () => {
    await act('#dismiss')
    await talk.waitFor({ state: 'hidden' })
  }
  const waitForMap = map => page.locator('body[data-map="' + map + '"][data-x] #world canvas').first().waitFor()
  const visit = async id => {
    await act('[data-spot="' + id + '"]')
    await talk.waitFor()
  }
  const snapshot = async stage => {
    const entry = await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('folio.game.rpg.1'))
      const { x, y, navEngine } = document.body.dataset
      const { asked, ticket, sailed } = save?.flags ?? {}
      const canvas = document.querySelector('#world canvas')
      return { engine: navEngine, canvas2d: !!canvas.getContext('2d'), x: +x, y: +y,
        width: innerWidth, height: innerHeight, save: save && { asked, ticket, sailed },
        text: document.querySelector('#talk[open] #line')?.innerText || document.querySelector('#bubble').innerText,
        goal: document.querySelector('#task').innerText }
    })
    visits.push({ route, stage, ...entry })
    assert.equal(entry.engine, engine)
    assert(entry.canvas2d)
    if (preview) assert.equal(entry.save, null)
    else assert.deepEqual(entry.save, { asked: !first, ticket: !stage.startsWith('asked'), sailed: stage.startsWith('delivered') })
    if (process.env.MIO_OUT) await page.screenshot({ path: dir + '/' + route + '-' + stage + '.jpg', quality: 91 })
    return entry
  }
  const bubble = async (stage, expected, task) => {
    await page.locator('#use').getByText(/阿澪/).waitFor()
    await page.locator('#bubble').waitFor()
    const { text, goal } = await snapshot(stage)
    if (!expected.test(text) || !task.test(goal)) issues.push({ route, stage, text, goal })
  }
  const speak = async (stage, expected) => {
    await visit('mio')
    assert.equal(await talk.locator('#speaker').innerText(), '阿澪')
    const { text } = await snapshot(stage)
    if (!expected.test(text)) issues.push({ route, stage, text })
    await close()
  }
  try {
    const href = new URL(url)
    if (preview) href.searchParams.set('preview', 'page7')
    await openGame(page, href.href)
    await waitForMap('library')
    if (preview) {
      await act('#guide')
      await close()
      await bindLedger(page, act, route)
    }
    await act('[data-spot="harbor"]')
    await waitForMap('harbor')
    if (!first) {
      await speak('asked', /渔网/)
      await bubble('asked-idle', /风|渔网/, /渔网/)
    }
    await visit('ticket')
    assert.match(await talk.locator('#reward').innerText(), /末班船票/)
    await close()
    await speak('held', /船长/)
    if (first) await page.setViewportSize(phone)
    await bubble('held-idle', /船长|舷梯/, /船长/)
    if (!preview) {
      await page.reload()
      await waitForMap('harbor')
      await bubble('held-reload', /船长|舷梯/, /船长/)
    }
    if (first) await page.setViewportSize(desktop)
    await visit('captain')
    assert.match(await talk.locator('#reward').innerText(), /票根/)
    await close()
    const destination = route === 'loan' ? /灯/ : route === 'keep' ? /纸船/ : /赶上|到齐|票根/
    const task = preview ? destination : /书局/
    await speak('delivered', destination)
    await bubble('delivered-idle', destination, task)
    if (preview) {
      await visitNightSpot(page, act, 'signal')
      await speak('signal', route === 'loan' ? /灯亮/ : /纸船已经/)
      await bubble('signal-idle', /书局.*汐/, /书局.*汐/)
    } else {
      await page.reload()
      await waitForMap('harbor')
      await bubble('delivered-reload', destination, task)
    }
  } finally { await page.close() }
}

try {
  await Promise.all(['request', 'pickup', 'loan', 'keep'].map(run))
  assert.deepEqual(issues, [])
  console.log('RPG-MIO', engine, visits.length, 'checks')
} catch (e) {
  report.error = String(e)
  throw e
} finally {
  await writeFile(dir + '/mio.json', JSON.stringify(report, null, 2) + '\n')
  await browser.close()
}
