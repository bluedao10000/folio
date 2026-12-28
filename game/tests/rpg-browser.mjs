import { openGame } from './navigation-page.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { playPharmacy } from './rpg-pharmacy.mjs'
import { bindLedger, visitNightSpot } from './rpg-night.mjs'

const dir = fileURLToPath(new URL('../build/rpg-screens/', import.meta.url))
const url = new URL('../build/bookshop/index.html', import.meta.url).href
const devices = [
  { tag: 'desktop', width: 1366, height: 850, touch: false },
  { tag: 'phone', width: 390, height: 844, touch: true },
]
const timeout = 12000
const checks = []
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })

async function run({ tag, width, height, touch }) {
  const binding = touch ? 'keep' : 'loan'
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: touch, isMobile: touch, offline: true,
  })
  page.setDefaultTimeout(timeout)
  const issues = [], events = [], captures = []
  let step = 'opening'
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => { if (m.type() === 'error') issues.push(m.text()) })
  page.on('request', r => { if (/^https?:/.test(r.url())) issues.push(r.url()) })
  page.on('websocket', socket => issues.push(socket.url()))
  page.on('requestfailed', r => issues.push(r.url() + ' ' + r.failure()?.errorText))
  const act = selector => touch ? page.locator(selector).tap() : page.locator(selector).click()
  const inspect = async (map, stage, capture = false) => {
    // A restored scene can mark its map before the renderer publishes the feet.
    await page.locator('body[data-map="' + map + '"][data-x][data-y] #world canvas').first().waitFor({ state: 'visible' })
    const state = await page.evaluate(async () => {
      await document.fonts.ready
      const { x, map, done, night } = document.body.dataset
      return {
        x: Number(x), map, done, night, online: navigator.onLine,
        width: innerWidth, content: document.documentElement.scrollWidth,
        message: document.querySelector('#talk[open]')?.innerText.trim(),
        guide: (map === 'pharmacy'
          ? document.querySelector('#court')?.shadowRoot?.querySelector('#task')
          : document.querySelector('#hall #guide'))?.innerText.trim(),
      }
    })
    assert.equal(state.map, map)
    assert.ok(Number.isFinite(state.x), stage + ' has no rendered position')
    assert.equal(state.online, false)
    assert(state.content <= state.width + 1, stage + ' horizontal overflow ' + state.content + ' > ' + state.width)
    assert.deepEqual(issues, [], stage + ': ' + issues.join(', '))
    events.push({ stage, ...state })
    if (capture) {
      const file = tag + '-' + stage + '.png'
      await page.screenshot({ path: dir + file })
      captures.push(file)
    }
    return state
  }
  const enterMap = async (target, map, direct = false) => {
    step = target + ' → ' + map
    await act(direct ? 'button[data-spot="' + target + '"]' : '#hall #guide')
    await inspect(map, target === 'exit' ? 'return-' + events.at(-1).map : map, target !== 'exit')
  }
  const converse = async (map, target, capture = false) => {
    step = map + ' / ' + target
    const dialog = page.locator('#talk[open]')
    await dialog.waitFor({ state: 'hidden' })
    await act('#hall #guide')
    await dialog.waitFor({ state: 'visible' })
    const state = await inspect(map, target, capture)
    assert(state.message, step + ' empty dialogue')
    await act('#dismiss')
    await dialog.waitFor({ state: 'hidden' })
    return state
  }
  try {
    await openGame(page, url)
    await page.waitForFunction(() => Number.isFinite(Number(document.body.dataset.x)))
    const opening = await inspect('library', 'opening', true)
    assert.notEqual(opening.done, 'yes')
    assert.match(opening.guide, /药屋/)
    step = 'movement'
    const before = await page.evaluate(() => Number(document.body.dataset.x))
    let point
    if (touch) {
      // Hit-test the exposed ground to avoid a mobile UI overlay or an object button.
      point = await page.evaluate(() => {
        for (const u of [.79, .71, .84, .23, .32]) {
          for (const v of [.58, .47, .66, .53, .43, .73]) {
            const x = Math.floor(innerWidth * u), y = Math.floor(innerHeight * v)
            const hit = document.elementFromPoint(x, y)
            if (hit?.closest('#world') && !hit.closest('button, a, [role="button"]')) return { x, y }
          }
        }
      })
      assert(point, 'No exposed point on #world')
      await page.touchscreen.tap(point.x, point.y)
      await page.waitForFunction(x => Math.abs(Number(document.body.dataset.x) - x) >= 3, before)
    } else {
      await page.keyboard.down('d')
      try {
        await page.waitForFunction(x => Number(document.body.dataset.x) - x >= 3, before)
      } finally { await page.keyboard.up('d') }
    }
    const moved = await inspect('library', 'moved')
    const movement = { input: touch ? 'tap' : 'KeyD', point, before, after: moved.x }
    assert(touch ? Math.abs(moved.x - before) >= 3 : moved.x - before >= 3)
    step = 'library → pharmacy'
    await act(touch ? '#hall #guide' : 'button[data-spot="pharmacy"]')
    await playPharmacy(page, { touch, capture: async name => {
      step = name
      await inspect('pharmacy', name, true)
    } })
    const returned = await inspect('library', 'return-pharmacy', true)
    assert.notEqual(returned.done, 'yes')
    const blossom = await converse('library', 'moon-seal', true)
    assert.match(blossom.message, /月露花印/)
    assert.match(blossom.guide, /借书簿/)
    assert.notEqual(blossom.done, 'yes')
    step = 'ledger / ' + binding
    await bindLedger(page, act, binding, name => inspect('library', name, true))
    await enterMap('harbor', 'harbor', !touch)
    await converse('harbor', 'mio', true)
    await converse('harbor', 'ticket')
    const captain = await converse('harbor', 'captain', true)
    assert.match(captain.guide, binding === 'loan' ? /引航灯/ : /纸船/)
    step = 'signal / ' + binding
    await visitNightSpot(page, act, 'signal')
    assert.match(await page.locator('#hall #toast').innerText(), binding === 'loan' ? /灯亮/ : /纸船/)
    // Photograph the response while the lamp swings or the paper boat drifts.
    await page.waitForTimeout(binding === 'loan' ? 320 : 720)
    await inspect('harbor', binding === 'loan' ? 'lamp-signal' : 'boat-signal', true)
    await enterMap('exit', 'library')
    const promise = await converse('library', 'promise', true)
    assert.match(promise.message, /营业牌/)
    step = 'closing sign'
    await visitNightSpot(page, act, 'sign')
    const coda = page.locator('#coda')
    await coda.waitFor()
    await coda.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    assert.match(await coda.innerText(), binding === 'loan' ? /阿澪/ : /纸船/)
    await inspect('library', 'shared', true)
    await enterMap('alley', 'alley')
    await converse('alley', 'dog', true)
    await converse('alley', 'lamp')
    await converse('alley', 'traveler', true)
    await enterMap('exit', 'library')
    assert.match((await converse('library', 'keeper', true)).message, /馆印/)
    step = 'settlement'
    await page.locator('body[data-map="library"][data-done="yes"]').waitFor({ state: 'attached' })
    assert.equal((await inspect('library', 'settled', true)).done, 'yes')
    step = 'persistence'
    await page.reload()
    await page.locator('body[data-map="library"][data-done="yes"]').waitFor({ state: 'attached' })
    const restored = await inspect('library', 'restored', true)
    assert.equal(restored.done, 'yes')
    assert.equal(restored.night, 'shared')
    await act('#hall #bag')
    const journal = await page.locator('#book[open] #notes').innerText()
    assert.match(journal, binding === 'loan' ? /汐的船票/ : /窗边的纸船/)
    assert.match(journal, /余 1 币/)
    assert.match(journal, /潮汐书局馆印/)
    assert.deepEqual(issues, [])
    checks.push({ tag, width, height, binding, movement, events, captures, issues })
    console.log('OK', tag, binding, 'offline RPG, pharmacy round trip, movement, ledger, signal, closing sign, 9 dialogues, settlement, reload')
  } catch (error) {
    await page.screenshot({ path: dir + tag + '-error.png', timeout: 3000 }).catch(() => {})
    throw new Error(tag + ' / ' + step + ': ' + error.message + ' ' + issues.join(', '), { cause: error })
  } finally { await page.close() }
}

try {
  // Separate contexts ensure the desktop save cannot make the phone run pass.
  for (const device of devices) await run(device)
  await writeFile(dir + 'checks.json', JSON.stringify(checks, null, 2) + '\n')
} finally { await browser.close() }
