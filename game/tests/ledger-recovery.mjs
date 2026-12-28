// File-origin regression. Only disturb persistent storage at the document boundary.
// The game must actually reveal, save and reopen the third line.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { lines } from '../src/rpg/night.ts'
import { writeFile } from 'node:fs/promises'

const key = 'folio.game.rpg.1'
const old = { version: 1, map: 'library', feet: { x: 312, y: 502 }, stars: 5,
  flags: { seed: true, bloom: true, asked: true, ticket: true, sailed: true, dog: true, lit: true, found: true, done: true } }
const results = []
const browser = await chromium.launch({ channel: 'chrome', headless: true })

async function check(file, engine, fault) {
  const url = new URL('../build/' + file, import.meta.url)
  if (engine !== 'default') url.searchParams.set('nav', engine)
  const page = await browser.newPage({ offline: true, isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const ink = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)).night.ink, key)
  const open = async () => {
    await page.locator('body[data-x] #hall #guide').tap()
    await page.locator('#ledger[open].single canvas').waitFor()
    assert.equal(await page.getAttribute('body', 'data-nav-engine'), engine === 'default' ? 'blood' : engine)
    assert.equal(await page.getAttribute('body', 'data-nav-fallback'), null)
  }
  try {
    await page.addInitScript(([key, seed, fault]) => {
      if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') {
        localStorage.setItem(key, JSON.stringify(seed))
        return
      }
      if (fault === 'empty') localStorage.removeItem(key)
      if (fault === 'legacy') localStorage.setItem(key, JSON.stringify(seed))
      if (fault === 'older') localStorage.setItem(key, JSON.stringify({
        ...seed, savedAt: Date.now() - 60000, night: { ink: 1 },
      }))
      if (fault === 'newer') localStorage.setItem(key, JSON.stringify({
        ...seed, savedAt: Date.now() + 10000, night: { ink: 6 },
      }))
    }, [key, old, fault])
    await page.goto(url.href)
    await open()
    const box = await page.locator('#ledger canvas').boundingBox()
    await page.touchscreen.tap(box.x + box.width * (lines[2].x - 403) / 437, box.y + box.height * lines[2].y / 550)
    await page.keyboard.press('Escape')
    await page.locator('#ledger').waitFor({ state: 'hidden' })
    assert.equal(await ink(), 4)
    await page.reload()
    await open()
    const expected = fault === 'newer' ? 6 : 4
    assert.equal(await page.getAttribute('#ledger', 'data-ink'), String(expected))
    assert.equal(await ink(), expected)
    assert.deepEqual(errors, [])
    results.push({ file, engine, fault, ink: expected })
    console.log('OK', file, engine, fault)
  } finally { await page.close() }
}

try {
  for (const file of ['潮汐书局.html', 'bookshop/index.html']) {
    for (const fault of ['empty', 'legacy', 'older', 'newer', 'none']) {
      await Promise.all(['ts', 'blood', 'default'].map(engine => check(file, engine, fault)))
    }
  }
  await writeFile(new URL('../build/ledger-recovery.json', import.meta.url), JSON.stringify(results, null, 2) + '\n')
} finally { await browser.close() }
