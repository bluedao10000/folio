/**
 * End-to-end Playwright verification of the bounded character stage
 * on the local SSR character chat pages (NO modal / NO page switching).
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(__dirname, '..')
const siteDir = path.resolve(webRoot, 'dist/site')
const readerApiEntry = path.resolve(webRoot, 'dist/reader-api/reader-api.js')
const folioAssetsHtml = existsSync(path.join(siteDir, 'folio-assets.html'))
  ? readFileSync(path.join(siteDir, 'folio-assets.html'), 'utf8')
  : ''
const chromeBin = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const screenshotDir = process.env.ACROBAT_SCREENSHOT_DIR || ''

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

const apothecaryWorld = {
  work: {
    work_id: '11111111-1111-4111-8111-111111111111',
    revision: 1,
    slug: 'apothecary-diaries-s3-2026',
    title: '药屋少女的呢喃',
    href: '/work/apothecary-diaries-s3-2026',
    intro: '花街药师猫猫卷入后宫疑案。',
  },
  characters: [
    { slug: 'maomao', name: '猫猫', href: '/work/apothecary-diaries-s3-2026/character/maomao', role: '药师' },
    { slug: 'jinshi', name: '壬氏', href: '/work/apothecary-diaries-s3-2026/character/jinshi', role: '后宫总管' },
  ],
  chapters: [
    { slug: 'episode-11', episode: 11, label: '第 11 集', title: '草药纸条', href: '/work/apothecary-diaries-s3-2026/chapter/episode-11', intro: '纸条上的墨迹。' },
  ],
  storylines: [],
  scenes: [],
}

const maomaoProfile = {
  work: { ...apothecaryWorld.work, edition_label: 'TV 动画', cast_title: '主要角色', origin: 'external' },
  character: apothecaryWorld.characters[0],
  intro: '花街出身的药师少女，对毒物与稀有药草毫无抵抗力。',
  characterTopics: [
    '猫猫为什么对毒药和稀奇药草这么着迷？',
    '猫猫在后宫破案时最看重什么线索？',
  ],
  appearances: apothecaryWorld.chapters,
  scene_previews: [],
}

const jinshiProfile = {
  work: { ...apothecaryWorld.work, edition_label: 'TV 动画', cast_title: '主要角色', origin: 'external' },
  character: apothecaryWorld.characters[1],
  intro: '掌管后宫事务的绝世美男子，表面温润从容，面对猫猫时却常常难掩真性情。',
  characterTopics: [
    '壬氏为什么总爱把棘手的差事交给猫猫？',
    '壬氏在后宫中刻意隐藏了什么真实身份？',
  ],
  appearances: apothecaryWorld.chapters,
  scene_previews: [],
}

async function startHarness() {
  const apiServer = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    const json = (v, code = 200) => {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(v))
    }
    if (url.pathname === '/api/v1/knowledge/worlds/apothecary-diaries-s3-2026') return json(apothecaryWorld)
    if (url.pathname === '/api/v1/knowledge/worlds/apothecary-diaries-s3-2026/characters/maomao') return json(maomaoProfile)
    if (url.pathname === '/api/v1/knowledge/worlds/apothecary-diaries-s3-2026/characters/jinshi') return json(jinshiProfile)
    if (url.pathname === '/api/v1/reader/roleplay/apothecary-diaries-s3-2026/episode-11/status') {
      const character = url.searchParams.get('character')
      const person = apothecaryWorld.characters.find(item => item.slug === character)
      const preview = person && url.searchParams.get('preview') === '1' ? {
        id: 'herb-note', character: person.slug, characterName: person.name,
        label: '草药纸条', prompt: '这张纸条上有草药味。', opening: person.name + '把纸条对着灯火照了照。',
      } : undefined
      return json({
        status: 'aired', episode: 11, revision: 1, title: '草药纸条', characterAvailable: !!person,
        characters: apothecaryWorld.characters.map(item => item.slug), preview,
      })
    }
    if (url.pathname === '/api/v1/reader/state') return json(null)
    if (url.pathname === '/api/v1/reader/guest/session') {
      return json({ id: '530b47f6-275d-4db6-9fc4-d62ef2669685', token: 'a'.repeat(64) })
    }
    if (url.pathname.startsWith('/api/v1/reader/exploration/')) {
      if (url.pathname.endsWith('/sessions')) return json({ sessions: [] })
      return json({ sessionId: '11111111-1111-4111-8111-111111111113', chapter: '', scene: '', turns: [] })
    }
    res.writeHead(404).end()
  })
  await new Promise(r => apiServer.listen(0, '127.0.0.1', r))
  const apiPort = apiServer.address().port
  const readerPort = apiPort + 230

  const ssr = spawn(process.execPath, [readerApiEntry], {
    env: {
      ...process.env,
      READER_API_HOST: '127.0.0.1',
      READER_API_PORT: String(readerPort),
      KNOWLEDGE_API_URL: `http://127.0.0.1:${apiPort}`,
      FOLIO_SITE_DOMAIN: 'example.org',
      IMAGE_PUBLIC_ORIGIN: 'https://img.example.org',
      MEDIA_PUBLIC_ORIGIN: 'https://media.example.org',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('reader-api timeout')), 10000)
    const poll = async () => {
      try {
        const r = await fetch(`http://127.0.0.1:${readerPort}/healthz`)
        if (r.ok) { clearTimeout(timer); resolve(); return }
      } catch {}
      setTimeout(poll, 100)
    }
    poll()
  })

  const proxyServer = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (url.pathname.startsWith('/assets/') || url.pathname === '/folio-assets.html') {
      const file = path.join(siteDir, url.pathname)
      if (existsSync(file)) {
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' })
        res.end(readFileSync(file))
        return
      }
    }
    if (url.pathname.startsWith('/api/v1/')) {
      const chunks = []
      for await (const c of req) chunks.push(c)
      const upstream = await fetch(`http://127.0.0.1:${apiPort}${req.url}`, {
        method: req.method,
        headers: req.headers['content-type'] ? { 'content-type': req.headers['content-type'] } : undefined,
        body: req.method !== 'GET' && req.method !== 'HEAD' ? Buffer.concat(chunks) : undefined,
      })
      res.writeHead(upstream.status, Object.fromEntries(upstream.headers))
      res.end(Buffer.from(await upstream.arrayBuffer()))
      return
    }
    const upstream = await fetch(`http://127.0.0.1:${readerPort}${req.url}`, {
      headers: { 'x-forwarded-host': req.headers.host || '', 'x-forwarded-proto': 'http' },
    })
    const headers = Object.fromEntries(upstream.headers)
    delete headers['set-cookie']
    let body = Buffer.from(await upstream.arrayBuffer())
    if ((headers['content-type'] || '').includes('text/html')) {
      body = Buffer.from(body.toString('utf8').replace('<!--# include virtual="/folio-assets.html" -->', folioAssetsHtml))
      delete headers['content-length']
    }
    res.writeHead(upstream.status, headers)
    res.end(body)
  })
  await new Promise(r => proxyServer.listen(0, '127.0.0.1', r))
  return {
    origin: `http://127.0.0.1:${proxyServer.address().port}`,
    close: () => {
      ssr.kill('SIGTERM')
      proxyServer.close()
      apiServer.close()
    },
  }
}

async function run() {
  const harness = await startHarness()
  const browser = await chromium.launch({
    executablePath: chromeBin,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  })

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', err => errors.push(String(err)))

    // Only use assets from the local build. CDN-only mode and its kill switch are
    // exercised in chat-companion-browser.mjs against a local publication server.
    await page.route('**/*', route => new URL(route.request().url()).origin === harness.origin ? route.continue() : route.abort())
    page.setDefaultTimeout(8000)
    const url = `${harness.origin}/work/apothecary-diaries-s3-2026/character/maomao?companionManifest=off&companionSeed=2026`
    await page.goto(url, { waitUntil: 'networkidle' })

    // 1. Verify local acrobatic stage boots lazily & directly ON the chat page (zero modal, zero dark-launch flag!)
    const canvas = page.locator('[data-acrobat-room] canvas[data-acrobat-stage="active"]')
    await canvas.waitFor({ state: 'visible', timeout: 10000 })
    assert.equal(await canvas.getAttribute('data-acrobat-theme'), 'apothecary-maomao')
    assert.equal(await page.locator('[data-folio-room="open"]').count(), 0, 'Must NOT open a separate modal page')
    assert.equal(await page.locator('[data-room-entry]').count(), 0, 'No separate room switch button needed')

    // 2. Verify chat composer typing, text selection, and scrolling work cleanly without obstruction
    const composer = page.locator('.scene-compose textarea').first()
    await composer.fill('直接在聊天页面看猫猫上下翻飞！')
    assert.equal(await composer.inputValue(), '直接在聊天页面看猫猫上下翻飞！')
    await composer.clear()
    await composer.blur()
    const scene = page.locator('[data-acrobat-page]')
    const assertBounded = async () => {
      const room = await canvas.boundingBox()
      const role = await page.locator('.scene-role').boundingBox()
      const input = await composer.boundingBox()
      assert.ok(room && role && input && room.width > 100 && room.height >= 142)
      for (const box of [role, input]) {
        assert.ok(room.x + room.width <= box.x + 1 || room.y + room.height <= box.y + 1, 'Stage must never occlude dialogue or typing')
      }
      assert.equal(await page.locator('body > canvas, body > .folio-acrobat-bar').count(), 0)
    }
    await assertBounded()
    const narrow = await canvas.boundingBox()
    await page.getByRole('button', { name: '展开舞台' }).click()
    assert.equal(await scene.getAttribute('data-acrobat-state'), 'wide')
    await page.waitForFunction(width => document.querySelector('[data-acrobat-stage]')?.clientWidth > width, narrow.width)
    const wide = await canvas.boundingBox()
    assert.ok(wide.width > narrow.width)
    await assertBounded()
    await page.getByRole('button', { name: '回到小景' }).click()
    await page.waitForFunction(width => document.querySelector('[data-acrobat-stage]')?.clientWidth === width, narrow.width)
    await page.waitForFunction(() => document.querySelector('canvas[data-acrobat-stage]')?.dataset.acrobatProps === 'ready')

    // Verify selecting text in the chat prompt area is not intercepted by the acrobatic stage
    const selectedText = await page.evaluate(() => {
      const target = document.querySelector('.scene-role')
      if (!target) return ''
      const range = document.createRange()
      range.selectNodeContents(target)
      const sel = window.getSelection()
      sel.removeAllRanges()
      sel.addRange(range)
      const text = sel.toString().trim()
      sel.removeAllRanges()
      return text
    })
    assert.ok(selectedText.length > 5, 'Expected chat body text selection to remain unobstructed')

    // Verify natural autonomous leaping (without calling callToLedge) on default idle schedule
    const natural = await page.evaluate(() => {
      const d = window.__FOLIO_ACROBAT_DEBUG__
      d.step(5.5)
      return d.getSnapshot()
    })
    assert.ok(natural.stats.jumpsCompleted >= 1, `Expected autonomous natural jump without callToLedge, got ${natural.stats.jumpsCompleted}`)

    // 3. Trigger live multi-ledge vertical leaps & capture mid-air desktop screenshot!
    await page.evaluate(() => {
      const d = window.__FOLIO_ACROBAT_DEBUG__
      d.spinWindmill()
      d.callToLedge(1, 0.52)
      d.step(0.55)
    })
    await page.waitForTimeout(80)
    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, 'chat-acrobat-desktop-midair.png') })
    }

    // Complete leap to top perch, then vault down to right shelf & ground!
    const stats = await page.evaluate(() => {
      const d = window.__FOLIO_ACROBAT_DEBUG__
      d.step(2.4)
      d.callToLedge(2, 0.45)
      d.step(2.2)
      d.callToLedge(0, 0.32)
      d.step(2.2)
      d.tossSeed()
      d.step(0.8)
      return d.getSnapshot()
    })
    assert.ok(stats.stats.jumpsCompleted >= 3, `Expected >= 3 multi-ledge jumps, got ${stats.stats.jumpsCompleted}`)
    const height = stats.ledges[0].y - Math.min(...stats.ledges.map(l => l.y))
    assert.ok(height >= 70 && stats.stats.maxVerticalSpanPx >= height - 1, `Expected entire room height ${height}, got ${stats.stats.maxVerticalSpanPx}`)
    assert.ok(stats.stats.visitedLedges.length >= 3, `Expected >= 3 distinct vertical ledges visited, got ${stats.stats.visitedLedges}`)
    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, 'chat-acrobat-desktop-active.png') })
    }

    // 4. Verify inline buttons (`抛种子`, `软垫/硬弹`, `逗猫猫`, `收起`/`唤出猫猫`) right on chat page!
    await page.getByRole('button', { name: '更多互动' }).click()
    await page.getByRole('button', { name: '软垫' }).click()
    await page.getByRole('button', { name: '硬弹' }).waitFor({ state: 'visible', timeout: 3000 })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '抛药籽' }).click()

    // 5. Verify mobile 390x844 layout & capture mobile screenshot
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(250)
    await page.evaluate(() => {
      const d = window.__FOLIO_ACROBAT_DEBUG__
      d.callToLedge(2, 0.5)
      d.step(0.55)
    })
    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, 'chat-acrobat-mobile-390.png') })
    }

    await assertBounded()

    // 6. Hide & re-show cleanly on Maomao
    await page.getByRole('button', { name: '更多互动' }).click()
    await page.getByRole('button', { name: '隐藏猫猫' }).click()
    await canvas.waitFor({ state: 'detached', timeout: 3000 })
    await page.getByRole('button', { name: '唤出猫猫' }).click()
    await canvas.waitFor({ state: 'visible', timeout: 5000 })

    // 7. Verify Jinshi (壬氏) character page boots his Imperial Moon-Pavilion theme directly WITHOUT ?companion=1!
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${harness.origin}/work/apothecary-diaries-s3-2026/character/jinshi?companionManifest=off&companionSeed=2027`, {
      waitUntil: 'networkidle',
    })
    const jinshiCanvas = page.locator('[data-acrobat-stage="active"][data-acrobat-theme="imperial-jinshi"]')
    await jinshiCanvas.waitFor({ state: 'visible', timeout: 10000 })
    assert.equal(await page.getByRole('button', { name: '抛药籽' }).count(), 0)
    await page.getByRole('button', { name: '更多互动' }).click()
    await page.getByRole('button', { name: '宫廷雅物' }).waitFor({ state: 'visible', timeout: 5000 })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '拨玉佩' }).click()
    const jinshiStats = await page.evaluate(() => {
      const d = window.__FOLIO_ACROBAT_DEBUG__
      d.step(0.16)
      return d.getSnapshot()
    })
    assert.ok(Math.abs(jinshiStats.toys.dollAngle) > 0.01, 'Jinshi must respond with a visible pendant swing')
    assert.equal(jinshiStats.stats.rollsCompleted, 0)
    assert.equal(jinshiStats.actor.rolling, false)
    assert.equal(jinshiStats.seed.flower, true)
    assert.ok(jinshiStats.actor.speech.length > 0)
    await assertBounded()
    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, 'chat-acrobat-jinshi-desktop.png') })
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(250)
      await page.evaluate(() => {
        const d = window.__FOLIO_ACROBAT_DEBUG__
        d.nudgeDoll()
        d.step(0.55)
      })
      await page.screenshot({ path: path.join(screenshotDir, 'chat-acrobat-jinshi-mobile-390.png') })
    }

    assert.equal(errors.length, 0, `Unexpected page errors: ${errors.join('\n')}`)
    console.log(
      `PASS: In-Page Chat Acrobat E2E Maomao (jumps=${stats.stats.jumpsCompleted}, span=${stats.stats.maxVerticalSpanPx}px) + Jinshi (pendant=${jinshiStats.toys.dollAngle}, theme=imperial-jinshi)`,
    )
  } finally {
    await browser.close()
    harness.close()
  }
}

run().catch(err => {
  console.error(err)
  process.exit(1)
})
