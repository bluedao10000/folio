import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { openScene, prompts, choices } from './fixture.mjs'

const fps = 30
const duration = 25
const proof = process.argv.includes('--proof')
const signature = process.env.MAOMAO_CTA_DOMAIN ||
  (await readFile(new URL('../../.local/site-domain', import.meta.url), 'utf8').catch(() => 'example.org')).trim()
assert.match(signature, /^[a-z0-9.-]+$/i, 'Expected a plain domain for the closing credit')
const out = resolve(process.env.MAOMAO_BUILD || fileURLToPath(new URL('../../.local/maomao/', import.meta.url)))
const frames = join(out, proof ? 'proof' : 'frames')
await mkdir(frames, { recursive: true })
const scene = await openScene()
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined,
  args: ['--force-device-scale-factor=3', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const page = await browser.newPage({
  isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', serviceWorkers: 'block',
})
const cdp = await page.context().newCDPSession(page)
const events = [], log = [], problems = scene.errors
const save = async (name, data) => writeFile(join(out, name), JSON.stringify(data, null, 2))
const at = seconds => Math.round(seconds * fps)
const marks = [0, .38, .62, .97, 1.35, 1.7, 2.25, 2.7, 4.5, 6.3, 6.9, 7.7, 9, 11.8, 14.1, 14.53,
  15.4, 16.3, 17.6, 18.85, 20.45, 21.4, 22.3, 23.04, 24.5].map(at)
let frame = 0, touch, last
function sound(type, gain = 1, pan = 0) { events.push({ time: frame / fps, type, gain, pan }) }
async function tap(selector, soundName) {
  const position = await page.evaluate(selector => {
    const actor = window.__FOLIO_ACROBAT_DEBUG__.getSnapshot().actor
    const el = document.querySelector(selector || '.folio-acrobat-canvas')
    const box = el.getBoundingClientRect()
    const x = box.x + (selector ? box.width / 2 : actor.x)
    const y = box.y + (selector ? box.height / 2 : actor.y - 32)
    if (selector && !el.contains(document.elementFromPoint(x, y))) throw Error('Occluded: ' + selector)
    return { x, y }
  }, selector)
  touch = { ...position, start: frame }
  await page.touchscreen.tap(position.x, position.y)
  if (soundName) sound(soundName, 1, (position.x / 390 - .5) * .65)
}
const input = '.person-chat-role textarea'
const keyframes = new Map()
for (const [index, start, span] of [[0, 3.12, 3.10], [1, 10.14, 3.82]]) {
  const chars = [...prompts[index]]
  const weights = chars.map((c, i) => /[，？]/.test(c) ? 2.25 : 1 + .29 * Math.sin(i * 2.4))
  const total = weights.reduce((a,b) => a + b, 0)
  let weight = 0
  for (const [i, text] of chars.entries()) {
    keyframes.set(at(start + span * weight / total), { text, i })
    weight += weights[i]
  }
}
async function waitFor(condition, description) {
  for (let i = 0; i < 200; i++) {
    if (await page.evaluate(condition)) return
    if (problems.length) break
    if (description === 'Opening scene') await page.clock.runFor(16)
    await sleep(10)
  }
  throw Error(description + ': ' + JSON.stringify(problems) + ' ' + (await page.locator('body').innerText()).slice(0, 440))
}
async function direct() {
  if (frame === at(.23) || frame === at(.37)) await tap(null, 'tap')
  if (frame === at(1.22)) await tap('.folio-acrobat-bar button:first-child', 'throw')
  const key = keyframes.get(frame)
  if (key) {
    if (!key.i) await tap(input, 'tap')
    await cdp.send('Input.insertText', { text: key.text })
    if (!(key.i % 2)) sound('key', .90 + .12 * Math.cos(key.i * 3), .10 * Math.sin(key.i))
  }
  if (frame === at(18.18)) {
    await tap('.scene-next-trigger', 'suggest')
    await waitFor(() => document.querySelectorAll('.scene-next-chip').length === 2, 'Two suggestions')
    assert.deepEqual(await page.locator('.scene-next-chip').allTextContents(), choices)
  }
  if (frame === at(20.16)) await tap('.scene-next-chip', 'select')
  const turn = [6.49, 14.16, 20.95].map(at).indexOf(frame)
  if (turn >= 0) {
    assert.equal(await page.locator(input).inputValue(), prompts[turn])
    await tap('.conversation-input .episode-roleplay-enter', 'send')
    await waitFor(() => !!document.querySelector('.scene-pending'), 'Pending speech')
  }
  const response = [7.22, 14.90, 21.68].map(at).indexOf(frame)
  if (response >= 0) {
    scene.respond()
    await waitFor(() => !document.querySelector('.scene-pending') && document.querySelector('.wc-roleplay-text'), 'Reply')
    assert.equal(await page.locator('.wc-roleplay-text').count(), response + 1)
    sound('reply')
    if (response === 1) {
      assert.equal(await page.locator('.scene-milestone').textContent(), '✦ 态度松动')
      sound('sparkle')
    }
  }
  if (frame === at(22.97)) sound('end')
}

// These are the only two overlays. Neither changes the product's DOM layout,
// dialogue, actions or canvas. A halo marks real taps and a footer closes the cut.
async function overlays() {
  await page.evaluate(domain => {
    const halo = document.createElement('div')
    halo.id = 'film-tap'
    halo.style.cssText = 'position:fixed;pointer-events:none;z-index:9999;border-radius:50%;border:1.5px solid #fff2bf;box-shadow:0 0 9px #ffd88390;background:#ffe6ac35;opacity:0'
    const end = document.createElement('div')
    end.id = 'film-signature'
    const label = document.createElement('span')
    label.textContent = domain + ' · 来找猫猫搭话'
    end.append(label)
    end.style.cssText = 'pointer-events:none;position:fixed;z-index:9998;top:675px;height:74px;left:10px;right:10px;display:grid;place-items:center;font:500 15px "PingFang SC",sans-serif;letter-spacing:1.4px;color:#ffe2a9;background:linear-gradient(#102022,#142a2a);border-radius:0 0 24px 24px;opacity:0'
    document.body.append(halo, end)
  }, signature)
}

async function sample() {
  return page.evaluate(({ frame, touch, fps }) => {
    const el = sel => document.querySelector(sel)
    const age = touch ? (frame - touch.start) / (fps * .32) : 1
    const halo = el('#film-tap')
    if (age < 1) {
      const r = 8 + age * 17
      Object.assign(halo.style, { left: touch.x - r + 'px', top: touch.y - r + 'px',
        width: 2*r+'px', height: 2*r+'px', opacity: String((1-age) ** 1.5) })
    } else halo.style.opacity = 0
    const fade = Math.max(0, Math.min(1, (frame / fps - 22.90) / .30))
    const end = el('#film-signature')
    end.style.opacity = String(Math.max(0, Math.min(1, (frame / fps - 22.70) / .20)))
    end.firstChild.style.opacity = String(fade * fade * (3 - 2 * fade))
    const { actor, seed, stats, flowers } = window.__FOLIO_ACROBAT_DEBUG__.getSnapshot()
    const role = el('.scene-role').getBoundingClientRect()
    const stage = el('[data-acrobat-stage]')
    const room = stage.getBoundingClientRect()
    const bar = el('.folio-acrobat-bar').getBoundingClientRect()
    const input = el('.conversation-input').getBoundingClientRect()
    const error = el('[role="alert"]')?.textContent
    const problem = error || (scrollY !== 0 || document.documentElement.scrollWidth > 390 ? 'viewport shifted ' + scrollY
      : devicePixelRatio !== 3 || stage.width !== Math.round(room.width * 3) ? 'stage resolution changed'
      : stage.dataset.acrobatSprite !== 'ready' || stage.dataset.acrobatProps !== 'ready' ? 'incomplete assets'
      : room.bottom > role.top || bar.bottom > role.top || input.bottom > 751 ? 'clipped chat'
      : null)
    const visible = sel => {
      const item = [...document.querySelectorAll(sel)].at(-1)?.getBoundingClientRect()
      return !!item && item.top >= role.top - 1 && item.bottom <= input.top
    }
    return { frame, problem, x: actor.x, y: actor.y, airborne: actor.airborne, rolling: actor.rolling, speech: actor.speech,
      bloom: seed.flower, flowers, rolls: stats.rollsCompleted, jumps: stats.jumpsCompleted,
      pending: !!el('.scene-pending'), user: visible('.conversation-reader'), answer: visible('.wc-roleplay-text'),
      cue: visible('.scene-cue'), milestone: visible('.scene-milestone'), choices: visible('.scene-next-chip') }
  }, { frame, touch, fps })
}

try {
  await page.route('**/*', route => new URL(route.request().url()).origin === scene.origin ? route.continue() : route.abort())
  page.on('pageerror', e => problems.push(e.message))
  page.on('response', res => { if (res.status() >= 400) problems.push(res.status() + ' ' + res.url()) })
  const start = Date.UTC(2026, 11, 28, 10)
  await page.clock.install({ time: new Date(start) })
  await page.clock.pauseAt(new Date(start + 1500))
  await page.goto(scene.url, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.clock.runFor(80)
  await waitFor(() => document.querySelector('[data-acrobat-sprite="ready"][data-acrobat-props="ready"]') && !!document.querySelector('.scene-line'), 'Opening scene')
  await overlays()
  assert.equal(scene.writes.length, 0)
  assert.equal(await page.evaluate(() => devicePixelRatio), 3)
  const locked = at(23.2)
  let held
  for (; frame < duration * fps; frame++) {
    if (frame <= locked) {
      const dt = Math.round((frame + 1) * 1000 / fps) - Math.round(frame * 1000 / fps)
      await page.clock.runFor(dt)
    }
    await direct()
    const s = await sample()
    if (s.problem || problems.length) throw Error(JSON.stringify({ s, problems }))
    if (last) {
      if (s.rolling && !last.rolling) sound('roll', .92)
      if (s.airborne && !last.airborne) sound('jump', .68)
      if (!s.airborne && last.airborne) sound('land', .72)
      if (s.bloom && !last.bloom) { sound('bounce'); sound('bloom') }
    }
    if (!last || s.speech !== last.speech || s.bloom !== last.bloom || frame % 60 === 0)
      console.log(frame, s.speech, s.rolls, s.jumps, s.bloom, s.user, s.answer)
    last = s
    log.push(s)
    if (!proof || marks.includes(frame)) {
      const png = held ?? Buffer.from((await cdp.send('Page.captureScreenshot', {
        format: 'png', optimizeForSpeed: true, fromSurface: true, captureBeyondViewport: false,
        clip: { x: 0, y: 58, width: 390, height: 694, scale: 1 },
      })).data, 'base64')
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1170, 2082])
      if (frame === locked) held = png
      await writeFile(join(frames, String(frame).padStart(4, '0') + '.png'), png)
    }
  }
  assert.equal(scene.turns.length, 3)
  assert.equal(scene.writes.length, 5)
  assert.ok(log.slice(0, at(1.22)).some(s => s.rolling), 'Double tap did not roll')
  assert.ok(log.slice(at(1.22), at(3)).some(s => s.bloom), 'Seed did not bloom')
  assert.ok(log.slice(at(14.9), at(17.9)).some(s => s.rolling && s.milestone), 'Warm reaction missing')
  for (const time of [8.2, 15.8, 22.6, 24]) {
    const s = log[at(time)]
    assert.ok(s.user && s.answer && s.cue, 'Partially obscured dialogue at ' + time)
  }
  assert.ok(log[at(19)].choices, 'Suggestions not visible')
  console.log('PASS', frame, 'frames,', events.length, 'Foley events')
} finally {
  await save(proof ? 'proof.json' : 'timeline.json', log)
  await save(proof ? 'proof-events.json' : 'events.json', events)
  await browser.close()
  await scene.close()
}
