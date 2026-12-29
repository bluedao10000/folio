import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

import { openGame } from './navigation-page.mjs'

// Adapted from fa12d425. --baseline points only at the frozen, pre-fix package.
const baseline = process.argv[2] === '--baseline'
assert(process.argv.length === (baseline ? 3 : 2))
const engine = process.env.FOLIO_TEST_NAV || 'blood'
const dir = fileURLToPath(new URL('../build/held-input/' + engine + '/', import.meta.url))
await mkdir(dir, { recursive: true })
const viewport = { width: 1366, height: 850 }
const browser = await chromium.launch({ channel: 'chrome', headless: true })

async function run(baseline) {
  const variant = baseline ? 'baseline' : 'candidate'
  const url = new URL('../build/' + (baseline ? 'hold-ab/A/bookshop' : 'bookshop') + '/index.html', import.meta.url)
  const saveKey = 'folio.game.rpg.1'
  const page = await browser.newPage({ viewport, offline: true })
  page.setDefaultTimeout(12000)
  const issues = [], steps = []
  const report = { variant, browser: browser.version(), viewport, saveKey, steps, issues, result: 'failed' }
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => { if (m.type() === 'error') issues.push(m.text()) })
  page.on('request', r => { if (/^https?:/.test(r.url())) issues.push(r.url()) })
  page.on('requestfailed', r => issues.push(r.url() + ' ' + r.failure()?.errorText))
  const { keyboard } = page
  const talk = page.locator('#talk[open]')
  const capture = async name => {
    const state = await page.evaluate(key => {
      const save = JSON.parse(localStorage.getItem(key))
      const dialog = document.querySelector('#talk[open]')
      return {
        map: save.map, asked: save.flags.asked, ticket: save.flags.ticket, sailed: save.flags.sailed, engine: document.body.dataset.navEngine,
        focus: document.activeElement.id, speaker: dialog?.querySelector('#speaker').textContent ?? null,
        text: dialog?.querySelector('#line').textContent ?? null, task: document.querySelector('#task').textContent,
      }
    }, saveKey)
    assert.equal(state.engine, engine)
    assert.equal(state.sailed, false)
    steps.push({ name, ...state })
    await page.screenshot({ path: dir + variant + '-' + name + '.png' })
    return state
  }
  try {
    await openGame(page, url.href)
    await page.locator('body[data-map="library"] #world canvas').first().waitFor()

    // A normal link inside a conversation must remain keyboard-accessible.
    await page.locator('[data-spot="desk"]').click()
    await talk.waitFor()
    await keyboard.press('Shift+Tab')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'archive')
    await keyboard.press('Enter')
    await page.waitForURL('**/archive.html')
    await page.locator('#rpg-back').click()
    await page.locator('body[data-map="library"] #world canvas').first().waitFor()
    // Archive links return to the default URL. Re-enter the requested engine in both arms.
    await openGame(page, url.href)
    await page.locator('body[data-map="library"][data-x] #world canvas').first().waitFor()
    await page.keyboard.press('j')
    await page.locator('#book[open]').waitFor()
    await page.keyboard.press('Escape')
    await page.locator('#book').waitFor({state:'hidden'})
    await page.locator('[data-spot="harbor"]').click()
    await page.locator('body[data-map="harbor"]').waitFor()
    const onGuide = () => page.evaluate(() => document.activeElement.id === 'guide')
    for (let i = 0; i < 15 && !(await onGuide()); i++) await keyboard.press('Tab')
    const start = await capture('guide')
    assert.equal(start.focus, 'guide')
    assert.equal(start.asked, false)
    assert.equal(start.ticket, false)

    // A second down without an intervening up sends a real repeat keydown in Chromium.
    await keyboard.down('Enter')
    await talk.waitFor()
    const initial = await capture('first-press')
    assert.equal(initial.speaker, '阿澪')
    assert.equal(initial.asked, true)
    assert.equal(initial.ticket, false)
    assert.equal(initial.focus, 'dismiss')
    await keyboard.down('Enter')
    const repeat = await capture('repeat')
    assert.equal(repeat.speaker, baseline ? null : '阿澪')
    await keyboard.down('Enter')
    await keyboard.up('Enter')
    if (baseline) await talk.locator('#reward').getByText(/末班船票/).waitFor()
    const released = await capture('release')
    assert.equal(released.speaker, baseline ? '风里的纸片' : '阿澪')
    assert.equal(released.ticket, baseline)
    assert.equal(released.asked, true)
    await keyboard.press('Enter')
    await talk.waitFor({ state: 'hidden' })
    if (!baseline) {
      assert(await onGuide())
      // Wait beyond the walk to the net so a queued action cannot hide behind the next press.
      const feet = () => page.evaluate(() => [document.body.dataset.x, document.body.dataset.y])
      const before = await feet()
      await page.waitForTimeout(2500)
      assert.deepEqual(await feet(), before)
      const idle = await capture('closed-without-action')
      assert.equal(idle.speaker, null)
      assert.equal(idle.ticket, false)
      assert.equal(idle.focus, 'guide')
      await keyboard.press('Enter')
      await talk.locator('#reward').getByText(/末班船票/).waitFor()
      const explicit = await capture('explicit-pickup')
      assert.equal(explicit.speaker, '风里的纸片')
      assert.equal(explicit.ticket, true)
      await keyboard.press('e')
    }

    // Both runs now have the ticket. Revisit Mio, then hold Space within reach.
    await page.locator('[data-spot="mio"]').click()
    await talk.waitFor()
    await keyboard.press('e')
    await talk.waitFor({ state: 'hidden' })
    await page.locator('#use').getByText(/阿澪/).waitFor()
    await keyboard.down('Space')
    await talk.waitFor()
    assert.equal(await talk.locator('#speaker').innerText(), '阿澪')
    await keyboard.down('Space')
    await keyboard.up('Space')
    const space = await capture('space-release')
    assert.equal(space.speaker, baseline ? null : '阿澪')
    assert.equal(space.ticket, true)
    if (!baseline) {
      await keyboard.press('Space')
      await talk.waitFor({ state: 'hidden' })
    }
    await page.reload()
    await page.locator('body[data-map="harbor"] #world canvas').first().waitFor()
    const restored = await capture('restored')
    assert.equal(restored.ticket, true)
    assert.match(restored.task, /船长/)
    assert.deepEqual(issues, [])
    report.result = baseline ? 'reproduced-unintended-pickup-and-dismissal' : 'passed'
    console.log('RPG-HOLD', variant, report.result)
  } catch (error) {
    report.error = String(error)
    await page.screenshot({ path: dir + variant + '-failed.png' })
    throw error
  } finally {
    await writeFile(dir + variant + '.json', JSON.stringify(report, null, 2) + '\n')
    await page.close()
  }
}

try {
  await run(baseline)
} finally { await browser.close() }
