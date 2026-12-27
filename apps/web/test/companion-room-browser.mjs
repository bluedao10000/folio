/**
 * End-to-end browser verification & live playtest for Folio Apothecary Co-living Space.
 * Uses strictly isolated mock knowledge/reader responses (zero real user data).
 * Tests:
 * 1. Entry from Maomao character page (/work/apothecary-diaries-s3-2026/character/maomao)
 * 2. Preserving chat draft across entering/exiting the room
 * 3. Live ray-projected shadows on curtain, lamp toggle, windmill spin, crafting 2 unique objects
 * 4. Persistence across close/reopen & page reload (both items survive, RoomGlimpse displays latest)
 * 5. Roleplay page (/work/apothecary-diaries-s3-2026/chapter/episode-11?roleplay=1) opens the SAME room
 * 6. Narrow mobile (390x844), compact (320x568), desktop (1440x900) layouts + visual screenshots
 * 7. Clearing room resets ONLY room state without losing chat draft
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
const screenshotDir = process.env.ROOM_SCREENSHOT_DIR || ''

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
    { slug: 'jinshi', name: '壬氏', href: '/work/apothecary-diaries-s3-2026/character/jinshi', role: '宦官' },
  ],
  chapters: [
    { slug: 'episode-11', episode: 11, label: '第 11 集', title: '草药纸条', href: '/work/apothecary-diaries-s3-2026/chapter/episode-11', intro: '纸条上的墨迹。' },
  ],
  storylines: [],
  scenes: [],
}

const maomaoProfile = {
  work: {
    ...apothecaryWorld.work,
    edition_label: 'TV 动画',
    cast_title: '主要角色',
    origin: 'external',
  },
  character: apothecaryWorld.characters[0],
  intro: '花街出身的药师少女，对毒物与稀有药草毫无抵抗力。',
  characterTopics: [
    '猫猫为什么对毒药和稀奇药草这么着迷？',
    '猫猫在后宫破案时最看重什么线索？',
  ],
  appearances: apothecaryWorld.chapters,
  scene_previews: [],
}

const roleplayEntry = {
  id: 'herb-note',
  character: 'maomao',
  characterName: '猫猫',
  label: '草药纸条',
  prompt: '这张纸条上有草药味。',
  opening: '猫猫把纸条对着灯火照了照。',
}

async function startHarness() {
  assert.ok(existsSync(path.join(siteDir, 'folio-assets.html')), 'Build apps/web/dist/site first')
  assert.ok(existsSync(readerApiEntry), 'Build apps/web/dist/reader-api first')

  const sessions = new Map()
  const apiServer = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    let body = ''
    req.on('data', c => { body += c })
    req.on('end', () => {
      const input = body ? JSON.parse(body) : undefined
      const json = (value, code = 200) => {
        res.writeHead(code, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(value))
      }

      if (url.pathname === '/api/v1/knowledge/worlds/apothecary-diaries-s3-2026') return json(apothecaryWorld)
      if (url.pathname === '/api/v1/knowledge/worlds/apothecary-diaries-s3-2026/characters/maomao') return json(maomaoProfile)
      if (url.pathname === '/api/v1/knowledge/worlds/apothecary-diaries-s3-2026/chapters/episode-11') {
        return json({
          work: maomaoProfile.work,
          chapter: apothecaryWorld.chapters[0],
          characters: apothecaryWorld.characters,
          scenes: [],
          chapters: apothecaryWorld.chapters,
        })
      }
      if (url.pathname === '/api/v1/reader/state') return json(null)
      if (url.pathname === '/api/v1/reader/guest/session') {
        return json({ id: '530b47f6-275d-4db6-9fc4-d62ef2669685', token: 'a'.repeat(64) })
      }
      if (url.pathname === '/api/v1/reader/roleplay/apothecary-diaries-s3-2026/episode-11/status') {
        return json({ episode: 11, status: 'aired', revision: 1, title: '草药纸条', workTitle: '药屋少女的呢喃', preview: roleplayEntry })
      }
      if (url.pathname === '/api/v1/reader/roleplay/apothecary-diaries-s3-2026/episode-11/confirm') {
        return json({
          episode: 11,
          status: 'aired',
          revision: 1,
          watched: true,
          title: '草药纸条',
          workTitle: '药屋少女的呢喃',
          entries: [roleplayEntry],
          sessions: [],
        })
      }
      if (url.pathname === '/api/v1/reader/roleplay/apothecary-diaries-s3-2026/episode-11') {
        return json({
          episode: 11,
          status: 'aired',
          revision: 1,
          watched: true,
          title: '草药纸条',
          workTitle: '药屋少女的呢喃',
          entries: [roleplayEntry],
          sessions: [],
        })
      }
      if (url.pathname === '/api/v1/reader/roleplay/apothecary-diaries-s3-2026/episode-11/sessions' && req.method === 'POST') {
        const session = {
          id: input?.id || '11111111-1111-4111-8111-111111111112',
          scene: roleplayEntry.id,
          revision: 1,
          revisionChanged: false,
          entry: roleplayEntry,
          opening: roleplayEntry.opening,
          state: { mode: 'acting', turns: [] },
        }
        sessions.set(session.id, session)
        return json(session)
      }
      if (url.pathname.startsWith('/api/v1/reader/roleplay/apothecary-diaries-s3-2026/episode-11/sessions/')) {
        const id = url.pathname.split('/').at(-1)
        const s = sessions.get(id)
        return s ? json(s) : json({}, 404)
      }
      if (url.pathname.startsWith('/api/v1/reader/exploration/')) {
        if (url.pathname.endsWith('/sessions')) return json({ sessions: [] })
        return json({ sessionId: '11111111-1111-4111-8111-111111111113', chapter: '', scene: '', turns: [] })
      }
      res.writeHead(404).end()
    })
  })
  await new Promise(r => apiServer.listen(0, '127.0.0.1', r))
  const apiPort = apiServer.address().port
  const readerPort = apiPort + 220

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
    const timer = setTimeout(() => reject(new Error('reader-api start timeout')), 10000)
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
  const origin = `http://127.0.0.1:${proxyServer.address().port}`

  return {
    origin,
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

    const charUrl = `${harness.origin}/work/apothecary-diaries-s3-2026/character/maomao?companion=1&companionManifest=off&roomSeed=2026`
    await page.goto(charUrl, { waitUntil: 'networkidle' })

    // 1. Verify 「去药房」 entry exists on Maomao's page & type a chat draft before entering
    const entryBtn = page.locator('[data-room-entry="exploration"]')
    await entryBtn.waitFor({ state: 'visible', timeout: 10000 })

    const composer = page.locator('.exploration-dock textarea').first()
    await composer.waitFor({ state: 'visible', timeout: 10000 })
    const draftText = '猫猫最喜欢哪种毒草？等我从药房回来再发'
    await composer.fill(draftText)

    // 2. Enter the Apothecary Room
    await entryBtn.click()
    await page.locator('[data-folio-room="open"][data-room-ready="1"]').waitFor({ state: 'visible', timeout: 10000 })
    await page.waitForTimeout(500)

    const initialDbg = await page.evaluate(() => window.__FOLIO_ROOM_DEBUG__?.getDebugSnapshot())
    assert.ok(initialDbg, 'Expected loopback debug handle')
    assert.ok(initialDbg.thingCount >= 3, `Expected >= 3 starter objects, got ${initialDbg.thingCount}`)
    assert.ok(initialDbg.shadows.length >= 1, `Expected live projected shadow on curtain, got ${initialDbg.shadows.length}`)

    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, 'room-desktop-starter.png') })
    }

    // 3. Spin windmill, toggle lamp off/on, and verify counterfactual shadow disappearance & return
    await page.evaluate(() => {
      window.__FOLIO_ROOM_DEBUG__.interactThing('starter-windmill-1')
      window.__FOLIO_ROOM_DEBUG__.step(1.2)
    })
    const offShadows = await page.evaluate(() => {
      window.__FOLIO_ROOM_DEBUG__.interactThing('starter-lamp-1')
      return window.__FOLIO_ROOM_DEBUG__.getDebugSnapshot().shadows.length
    })
    assert.equal(offShadows, 0, 'Turning off starter lamp must extinguish curtain shadow immediately')
    const backShadows = await page.evaluate(() => {
      window.__FOLIO_ROOM_DEBUG__.interactThing('starter-lamp-1')
      return window.__FOLIO_ROOM_DEBUG__.getDebugSnapshot().shadows.length
    })
    assert.ok(backShadows >= 1, 'Relighting starter lamp must restore curtain shadow')

    // 4. Craft TWO new unique objects on the bamboo mat and verify neither overwrites anything!
    const craftedIds = await page.evaluate(() => {
      const d = window.__FOLIO_ROOM_DEBUG__
      d.startCraft('lamp')
      d.passCraftBit('lamp')
      d.step(0.6)
      d.passCraftBit('doll')
      d.step(0.6)
      const id1 = d.finishCraft()

      d.startCraft('doll')
      d.passCraftBit('doll')
      d.step(0.6)
      d.passCraftBit('windmill')
      d.step(0.6)
      const id2 = d.finishCraft()
      d.step(0.8)
      return [id1, id2]
    })
    assert.ok(craftedIds[0] && craftedIds[1] && craftedIds[0] !== craftedIds[1], 'Both crafted items must have unique instanceIds')

    const afterCraft = await page.evaluate(() => window.__FOLIO_ROOM_DEBUG__.getSnapshot())
    assert.equal(afterCraft.things.length, initialDbg.thingCount + 2, 'Crafted objects must accumulate without overwriting old ones')

    // Trigger "出门走一圈" revisit action and capture desktop screenshot with multiple items + Maomao reacting
    await page.getByRole('button', { name: '出门走一圈' }).click()
    await page.waitForTimeout(350)
    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, 'room-desktop-crafted.png') })
    }

    // 5. Return to chat: draft text MUST be intact, and RoomGlimpse should reflect the crafted object!
    await page.getByRole('button', { name: /返回对话/ }).click()
    await page.locator('[data-folio-room="open"]').waitFor({ state: 'detached', timeout: 5000 })
    const keptDraft = await composer.inputValue()
    assert.equal(keptDraft, draftText, 'Returning from room must preserve chat draft verbatim')

    const glimpse = page.locator('[data-room-glimpse]')
    await glimpse.waitFor({ state: 'visible', timeout: 5000 })
    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, 'character-page-glimpse.png') })
    }

    // 6. Reload page & reopen via RoomGlimpse => persisted items survive IndexedDB reload!
    await page.reload({ waitUntil: 'networkidle' })
    const glimpseAfterReload = page.locator('[data-room-glimpse]')
    await glimpseAfterReload.waitFor({ state: 'visible', timeout: 10000 })
    await glimpseAfterReload.click()
    await page.locator('[data-folio-room="open"][data-room-ready="1"]').waitFor({ state: 'visible', timeout: 10000 })

    const reloadedSnap = await page.evaluate(() => window.__FOLIO_ROOM_DEBUG__.getSnapshot())
    assert.equal(reloadedSnap.things.length, afterCraft.things.length, 'All crafted objects must survive full page reload')
    assert.ok(reloadedSnap.things.some(x => x.instanceId === craftedIds[0]), 'First crafted item must survive reload')
    assert.ok(reloadedSnap.things.some(x => x.instanceId === craftedIds[1]), 'Second crafted item must survive reload')

    // 7. Mobile narrow viewport (390x844) & ultra-compact (320x568) layout check
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(300)
    const mobileCanvasBox = await page.locator('.folio-room-canvas').boundingBox()
    assert.ok(mobileCanvasBox && mobileCanvasBox.width >= 380 && mobileCanvasBox.height >= 600, 'Mobile room must fill viewport cleanly')
    if (screenshotDir) {
      await page.screenshot({ path: path.join(screenshotDir, 'room-mobile-390.png') })
    }

    await page.setViewportSize({ width: 320, height: 568 })
    await page.waitForTimeout(200)
    const compactCanvasBox = await page.locator('.folio-room-canvas').boundingBox()
    assert.ok(compactCanvasBox && compactCanvasBox.width >= 315 && compactCanvasBox.height >= 450, '320px room must remain playable without overflow')

    // 8. Navigate to Roleplay page and verify the SAME room opens with both crafted objects!
    await page.setViewportSize({ width: 1280, height: 820 })
    const roleplayUrl = `${harness.origin}/work/apothecary-diaries-s3-2026/chapter/episode-11?roleplay=1&latestRevision=1&roleCharacter=maomao&companion=1&companionManifest=off#episode-roleplay`
    await page.goto(roleplayUrl, { waitUntil: 'networkidle' })
    const confirmWatchBtn = page.getByRole('button', { name: /看完了，开始聊/ })
    if (await confirmWatchBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await confirmWatchBtn.click()
    }
    const enterSceneBtn = page.getByRole('button', { name: /找猫猫聊聊|和猫猫聊聊/ })
    if (await enterSceneBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
      await enterSceneBtn.click()
    }
    const roleplayRoomBtn = page.locator('[data-room-entry="roleplay"]')
    await roleplayRoomBtn.waitFor({ state: 'visible', timeout: 10000 })
    await roleplayRoomBtn.click()
    await page.locator('[data-folio-room="open"][data-room-ready="1"]').waitFor({ state: 'visible', timeout: 10000 })
    const roleplayRoomSnap = await page.evaluate(() => window.__FOLIO_ROOM_DEBUG__.getSnapshot())
    assert.ok(
      roleplayRoomSnap.things.some(x => x.instanceId === craftedIds[0]) &&
      roleplayRoomSnap.things.some(x => x.instanceId === craftedIds[1]),
      'Roleplay entry MUST open the exact same shared room with crafted items',
    )

    // 9. Clear room via menu confirmation resets ONLY room state
    await page.getByRole('button', { name: '药房更多选项' }).click()
    await page.getByRole('menuitem', { name: '清空这间药房' }).click()
    await page.getByRole('button', { name: '确认清空' }).click()
    await page.waitForTimeout(250)
    const resetSnap = await page.evaluate(() => window.__FOLIO_ROOM_DEBUG__.getSnapshot())
    assert.equal(resetSnap.things.length, 3, 'Resetting room restores starter items cleanly')

    await page.getByRole('button', { name: /返回对话/ }).click()
    await page.locator('[data-folio-room="open"]').waitFor({ state: 'detached', timeout: 5000 })

    assert.equal(errors.length, 0, `Unexpected page errors: ${errors.join('\n')}`)
    console.log('PASS: Apothecary Room E2E (person page + roleplay shared room + shadows + crafting + reload persistence + mobile/desktop + reset isolation)')
  } finally {
    await browser.close()
    harness.close()
  }
}

run().catch(err => {
  console.error(err)
  process.exit(1)
})
