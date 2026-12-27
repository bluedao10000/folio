import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { library } from '../tools/pack.mjs'

const dir = fileURLToPath(new URL('../build/screens/', import.meta.url))
const start = new URL('../build/bookshop/archive.html', import.meta.url).href
const [post, space] = library()
const runs = [
  { tag: 'desktop', width: 1366, height: 768, order: [post, space] },
  { tag: 'phone', width: 390, height: 844, order: [space, post], mobile: true },
  { tag: 'small', width: 320, height: 568, order: [post, space], mobile: true, reduced: true },
  { tag: 'landscape', width: 844, height: 390, order: [space, post], mobile: true, reduced: true, blocked: true },
]
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const checks = []
try {
  await Promise.all(runs.map(async ({ tag, width, height, mobile, reduced, order, blocked }) => {
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: !!mobile, hasTouch: !!mobile,
      reducedMotion: reduced ? 'reduce' : 'no-preference', offline: true,
    })
    const issues = []
    let stageLoads = 0
    page.setDefaultTimeout(4000)
    page.on('pageerror', e => issues.push(e.message))
    page.on('console', m => { if (m.type() === 'error') issues.push(m.text()) })
    page.on('request', r => {
      if (r.url().endsWith('/stage.js')) stageLoads++
      if (/^https?:/.test(r.url())) issues.push(r.url())
    })
    if (blocked) await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage unavailable') } })
    })
    const click = async target => mobile ? target.tap() : target.click()
    const primary = () => click(page.locator('main .primary'))
    const journal = () => click(page.locator('#journal'))
    const screen = async (name, capture = false) => {
      if (!reduced) await page.waitForSelector('#stage[data-ready=true] canvas')
      else assert.equal(await page.locator('canvas').count(), 0)
      await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())))
      const problems = await page.evaluate(() => {
        const bad = []
        if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('horizontal overflow')
        const head = document.querySelector('header').getBoundingClientRect()
        const notice = document.querySelector('#notice')
        const bottom = notice.hidden ? innerHeight : notice.getBoundingClientRect().top
        const section = document.querySelector('main section').getBoundingClientRect()
        if (section.bottom > bottom + 2) bad.push('content below viewport ' + section.bottom + ' > ' + bottom)
        for (const b of document.querySelectorAll('button:not(:disabled)')) {
          const rect = b.getBoundingClientRect()
          if (!rect.width) continue
          if (rect.height < 43 || rect.width < 43 || rect.left < -1 || rect.right > innerWidth+1)
            bad.push('target ' + b.innerText)
          if (b.closest('main') && rect.top + scrollY < head.bottom + scrollY) bad.push('overlap ' + b.innerText)
        }
        return bad
      })
      assert.deepEqual(problems, [], tag + ' ' + name + ' ' + problems.join(', '))
      if (capture) {
        if (!reduced) await page.waitForTimeout(500)
        await page.screenshot({ path: dir + tag + '-' + name + '.png' })
      }
    }
    await page.goto(start)
    await screen('cover', true)
    assert.equal(await page.locator('#notice').isVisible(), !!blocked)
    await journal()
    assert.equal(await page.locator('dialog .memory').count(), 0)
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('dialog').isVisible(), false)
    if (mobile) await click(page.locator('.read-free'))
    else {
      await page.locator('.read-free').focus()
      await page.keyboard.press('Enter')
    }
    await screen('shelf', true)
    let n = 0
    for (const book of order) {
      await click(page.locator('.volume').filter({ hasText: book.title }))
      assert.equal(await page.locator('.story p').textContent(), book.excerpt)
      await screen(book.work, true)
      for (const actor of book.actors) {
        const choose = () => click(page.locator('.actor').filter({ hasText: actor.name }))
        await choose()
        assert.equal(await page.locator('.words p').textContent(), actor.moment)
        await screen('meet', !n)
        await click(page.locator('.quiet'))
        await choose()
        await primary()
        assert.equal(await page.locator('.words p').textContent(), actor.echo)
        assert.equal(await page.locator('#journal span').textContent(), ++n + ' / 4')
        await screen('echo', n === 1)
        await journal()
        assert.equal(await page.locator('dialog .memory').count(), n)
        assert.equal(await page.locator('dialog .letter').count(), Number(n > 2))
        await screen('journal', n === 4)
        await click(page.locator('.close'))
        assert.equal(await page.locator('.words p').textContent(), actor.echo)
        if (n % 2) await click(page.locator('.quiet'))
        else await primary()
      }
    }
    await click(page.locator('#exit'))
    await page.reload()
    assert.equal(await page.locator('#journal span').textContent(), blocked ? '0 / 4' : '4 / 4')
    assert.deepEqual(issues, [])
    assert.equal(stageLoads, reduced ? 0 : 2)
    checks.push({ tag, width, height, renderer: reduced ? 'static' : 'Phaser Canvas',
      encounters: n, persistence: blocked ? 'in-memory' : 'reload', errors: issues })
    console.log('OK', tag, n, 'encounters')
    await page.close()
  }))
  await writeFile(dir + 'checks.json', JSON.stringify(checks, null, 2))
} finally { await browser.close() }
