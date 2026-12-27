import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('../build/shop-screens/', import.meta.url))
const url = new URL('../build/bookshop/archive.html', import.meta.url).href
const devices = [
  { tag: 'desktop', width: 1366, height: 768, touch: false },
  { tag: 'phone', width: 390, height: 844, touch: true },
]
const trials = [
  { name: 'postage', win: 'no', nights: [
    ['stay', 'captain', 'spike'], ['stay', 'spike', 'mio'], ['lend', 'captain', 'spike'],
  ] },
  { name: 'penpal', win: 'yes', nights: [
    ['stay', 'captain', 'spike'], ['stay', 'spike', 'mio'], ['lend', 'spike', 'captain'],
  ] },
  { name: 'proof', win: 'yes', invite: 'invite-captain', nights: [
    ['stay', 'spike', 'captain'], ['lend', 'captain', 'spike', 'aid'], ['stay', 'ein', 'mio'],
  ] },
  { name: 'fee', win: 'no', nights: [
    ['lend', 'mio', 'ein'], ['stay', 'mio', 'spike'], ['stay', 'ein', 'mio'],
  ] },
  { name: 'reversed', win: 'yes', nights: [
    ['lend', 'ein', 'mio'], ['stay', 'mio', 'spike'], ['stay', 'ein', 'mio'],
  ] },
]

await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const checks = []
async function run({ tag, width, height, touch }, { name, win, invite, nights }) {
  const label = tag + '-' + name
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: touch, isMobile: touch, offline: true,
  })
  const issues = [], actions = [], captures = []
  page.setDefaultTimeout(5000)
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', m => { if (m.type() === 'error') issues.push(m.text()) })
  page.on('request', r => { if (/^https?:/.test(r.url())) issues.push(r.url()) })
  page.on('websocket', socket => issues.push(socket.url()))
  page.on('requestfailed', r => issues.push(r.url() + ' ' + r.failure()?.errorText))
  const inspect = async (stage, capture) => {
    const selector = stage === 'cover'
      ? 'button[data-shop="start"]'
      : 'main section[data-counter="' + stage + '"]'
    await page.locator(selector).waitFor({ state: 'visible' })
    const layout = await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].filter(img => img.getClientRects().length && img.loading !== 'lazy')
        .map(img => img.decode()))
      return [document.documentElement.scrollWidth, innerWidth]
    })
    assert(layout[0] <= layout[1] + 1, label + ' ' + stage + ' horizontal overflow ' + layout.join(' > '))
    assert.deepEqual(issues, [], label + ' ' + stage + ': ' + issues.join(', '))
    if (capture) {
      const file = label + '-' + capture + '.png'
      await page.screenshot({ path: dir + file, fullPage: true, animations: 'disabled' })
      captures.push(file)
    }
  }
  const choose = async (action, expected, capture) => {
    const button = page.locator('button[data-shop="' + action + '"]:visible')
    if (touch) await button.tap()
    else await button.click()
    actions.push(action)
    await inspect(expected, capture)
  }
  try {
    await page.goto(url)
    assert.equal(await page.evaluate(() => navigator.onLine), false)
    await inspect('cover', name === 'proof' && 'cover')
    await choose('start', 'orders', name === 'proof' && 'orders')
    for (const [i, [job, sender, recipient, correction]] of nights.entries()) {
      await choose(job, 'send', name === 'proof' && i === 0 && 'send')
      await choose(sender, 'receive')
      // Preserve the order and first signature across navigation, without injecting state.
      if (i === 1) {
        await page.reload()
        actions.push('reload')
        await inspect('cover')
        await choose('start', 'receive', name === 'proof' && 'restored-receive')
      }
      await choose(recipient, 'bind', i === 0 ? 'bind' : i === 2 && 'final-binding')
      if (i === 2 && name === 'postage') assert.match(await page.locator('main').innerText(), /另付回邮费/)
      if (i === 2 && name === 'penpal') assert.match(await page.locator('main').innerText(), /已免 2 币回邮费/)
      if (correction) {
        await choose('bind', 'proof', 'proof')
        await choose(correction, 'receipt', 'corrected')
      } else {
        await choose('bind', 'receipt', i === 0 && 'receipt')
      }
      await choose('next', i === 2 ? 'closing' : 'orders', i === 2 && 'closing')
    }
    await page.locator('main [data-win="' + win + '"]').waitFor({ state: 'visible' })
    if (invite) await choose(invite, 'orders', 'reopened')
    assert.deepEqual(issues, [], label + ': ' + issues.join(', '))
    checks.push({ label, width, height, touch, offline: true, win, actions, captures, issues })
    console.log('OK', label, 'win=' + win, 'restored on night 2')
  } catch (error) {
    await page.screenshot({ path: dir + label + '-error.png', fullPage: true }).catch(() => {})
    throw new Error(label + ' after ' + actions.join(' → ') + ': ' + error.message, { cause: error })
  } finally {
    await page.close()
  }
}

try {
  for (const trial of trials) await Promise.all(devices.map(device => run(device, trial)))
  await writeFile(dir + 'checks.json', JSON.stringify(checks, null, 2) + '\n')
} finally {
  await browser.close()
}
