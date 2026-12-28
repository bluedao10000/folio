// ROOM-05. Serve the production client and a local publication manifest. The
// catalog and the turn replies are HTTP fixtures, never calls to a live model.
// COMPANION_CDN_DIR may point at an existing cdn-preview for real atlas review.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const root = fileURLToPath(new URL('..', import.meta.url))
const { COMPANION_CDN_DIR: cdn, COMPANION_SITE_DIR: site = join(root, 'dist/site'),
  COMPANION_SCREENSHOT_DIR: output, CHROME_BIN } = process.env
const shell = readFileSync(join(site, 'index.html'))
const manifestPath = '/published/v1/companions/manifest.json'
const readJson = file => JSON.parse(readFileSync(file, 'utf8'))
const genericKey = 'apothecary-diaries-s3-2026/chou-u'

// Public character keys, credited names and latest matching scene IDs as of
// 2026-12-28. Keep these expectations independent of the UI mapping.
const roster = [
  ['seitokai-ana-tv-2026/hisako', '古都吹寿子', '寿子', 'cast-49f5c143ee85', 11, 1, '学生会也有洞！', '学生会会长', '递申请', 'study'],
  ['dark-summoner-on-air-2026/roni', '罗尼', '罗尼', 'roni', 12, 2, '黑暗召唤师在地下恋爱中', '信仰虔诚的神官，起初反对接纳召唤师', '摇铜铃', 'arcade'],
  ['ranma-half-s3-2026/ranma', '早乙女乱马', '早乙女乱马', 'ranma', 10, 2, '乱马1/2', '进山修行的武术少年', '晃水壶', 'court'],
  ['seitokai-ana-tv-2026/arisu', '照井有栖', '有栖', 'cast-51e7c2ca509a', 9, 1, '学生会也有洞！', '负责社团预算的学生会会计', '核票据', 'study'],
  ['seitokai-ana-tv-2026/komaro', '陆奥小麻吕', '小麻吕', 'cast-3eb0412ebe9a', 10, 1, '学生会也有洞！', '水之江梅的同班同学，担任学生会庶务', '递掸子', 'study'],
  ['ranma-half-s3-2026/ryoga', '响良牙', '良牙', 'cast-c3be41069c14', 11, 1, '乱马1/2', '想在再次交手时战胜乱马', '指方向', 'court'],
  ['dark-summoner-on-air-2026/amona', '阿莫娜', '阿莫娜', 'cast-5718384a6ff2', 12, 2, '黑暗召唤师在地下恋爱中', '使用召唤术的冒险者，小队新成员', '画法阵', 'arcade'],
  ['fx-fighter-kurumi-tv-2026/kurumi', '福贺久留美', '久留美', 'cast-3f77702f20f2', 12, 1, 'FX战士久留美', '发现家中亏损、后来开始接触外汇交易的主人公', '看走势', 'study'],
  ['nia-liston-tv-2026/nia', '倪亚·利斯顿', '倪亚', 'cast-78281931da06', 11, 1, '乱世千金倪亚·利斯顿', '原本病弱，靠前世武技逐渐恢复的少女', '请过招', 'court'],
  ['sekamajo-tv-2026/rona', '罗娜', '罗娜', 'cast-13224232f098', 11, 1, '世界最强的魔女，就此开始', '被家族逐出、以「互联网」探索世界的少女', '找线索', 'observatory'],
  ['reborn-as-space-mercenary-tv-2026/hiro', '希罗', '西罗', 'cast-d9c669b180b0', 12, 1, '一觉醒来就有了最强装备跟太空船 决定以自家独栋建筑为目标当佣兵自由过活', '原名佐藤孝弘，克里希纳号船长，初来乍到的佣兵', '下委托', 'observatory'],
  ['reincarnated-as-a-sword-s2-2026/fran', '芙兰', '芙兰', 'cast-d623ea7b9319', 11, 1, '转生就是剑 第二季', '黑猫族的冒险者，与有灵魂的剑师父同行', '端咖喱', 'arcade'],
  ['wild-last-boss-appeared-s2-2026/luphas', '露法斯', '露法丝', 'cast-f9398c82cb8d', 12, 1, '野生的大魔王出现了！第二季', '重聚旧部，想知道女神意图的黑翼霸王', '拾黑羽', 'arcade'],
  ['ramparts-of-ice-s2-2026/miki', '安昙美姬', '美姬', 'cast-052b3188afaa', 11, 1, '冰之城墙', '拒绝好友告白后心事重重', '递纸条', 'study'],
  ['toaru-item-tv-2026/mugino', '麦野沈利', '麦野沈利', 'cast-97579e2e6bfe', 10, 1, '某暗部的少女共栖', '暗部四人小队「道具」的领队', '报情况', 'observatory'],
  ['horemajo-tv-2026/rose', '罗泽', '罗泽', 'cast-ecff22fc452c', 11, 1, '你好，我是受心上人所托来做恋爱药的魔女。', '在湖心小岛制药、暗恋骑士的魔女', '敲敲门', 'arcade'],
  ['romelia-war-chronicle-tv-2026/romelia', '罗梅莉亚', '罗梅莉亚', 'cast-a2704e0957c8', 11, 1, '罗梅莉亚战记', '讨伐后回到家乡的伯爵千金', '点物资', 'arcade'],
  ['magical-explorer-tv-2026/kosuke', '泷音幸助', '幸助', 'cast-45df20eb4b0e', 12, 1, '魔法★探险家', '转生为游戏配角、魔力充沛却不擅长放出魔法的青年', '解个谜', 'arcade'],
  [genericKey, '赵迂', '赵迂', 'chou-u', 12, 2, '药屋少女的呢喃', '学徒', '打招呼'],
].map(([key, name, credit, id, episode, revision, title, role, action, setting]) => {
  const [work, slug] = key.split('/')
  const path = '/work/' + work
  const person = { name, slug, role, href: path + '/character/' + slug }
  const chapter = { slug: 'episode-' + episode, episode, label: '第 ' + episode + ' 集',
    title: '片刻闲谈', href: path + '/chapter/episode-' + episode }
  const entry = { id: 'chat-' + slug, characterName: credit, character: id, label: chapter.title,
    opening: '你来了，要聊点什么？', prompt: '有什么想聊的？' }
  return { key, name, credit, work, slug, episode, revision, title, person, chapter, entry, action, setting }
})
const cast = roster.filter(r => r.key !== genericKey)
assert.equal(new Set(cast.map(r => r.key)).size, 18)

const files = new Map()
function portableManifest() {
  const fixture = join(root, 'test/fixtures/companion-mock-pack')
  const config = readJson(join(fixture, 'character.json'))
  const atlas = readJson(join(fixture, 'atlas.json'))
  const packs = {}
  for (const r of roster) {
    const prefix = '/published/v1/companions/packs/' + r.key + '/test/'
    const identity = { workId: r.work, characterId: r.slug, displayName: r.name }
    const pack = { ...identity, packSha256: 'a'.repeat(64), assetVersion: config.assetVersion,
      packUrl: prefix + 'pack.json', atlasUrl: prefix + 'atlas.png', fallbackUrl: prefix + 'fallback.png' }
    packs[r.key] = pack
    files.set(pack.packUrl, JSON.stringify({ ...pack, schemaVersion: 1, assetKey: r.key, atlas,
      config: { ...config, ...identity, workTitle: r.title } }))
    files.set(pack.atlasUrl, readFileSync(join(fixture, 'atlas.png')))
    files.set(pack.fallbackUrl, readFileSync(join(fixture, 'fallback.png')))
  }
  return { schemaVersion: 1, enabled: true, manifestVersion: 1, packs }
}
const manifest = cdn ? readJson(join(cdn, manifestPath)) : portableManifest()
for (const r of roster) {
  const pack = manifest.packs[r.key]
  assert.equal(pack?.displayName, r.name, 'Missing or incorrect CDN entry for ' + r.key)
  if (cdn) for (const path of [pack.packUrl, pack.atlasUrl, pack.fallbackUrl]) {
    assert.ok(path.startsWith('/published/v1/companions/packs/' + r.key + '/') && !path.includes('..'))
    files.set(path, readFileSync(join(cdn, path)))
  }
}
const results = [], errors = [], sessions = new Map(), writes = []
const quietText = '你先别说话，陪我一会。'
const cueText = '你收到了那张纸条吗？'
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' }

const service = createServer(async (req, res) => {
  try {
    const { pathname: path, searchParams } = new URL(req.url, 'http://localhost')
    const send = (type, value) => res.writeHead(200, { 'Content-Type': type }).end(value)
    const json = value => send('application/json', JSON.stringify(value))
    if (path.startsWith('/assets/') && !path.includes('..'))
      return send(mime[extname(path)] || 'application/octet-stream', readFileSync(join(site, path)))
    if (path === manifestPath) return json(manifest)
    if (files.has(path)) return send(mime[extname(path)], files.get(path))
    if (path.startsWith('/work/')) return send('text/html; charset=utf-8', shell)
    if (path === '/favicon.ico') return res.writeHead(204).end()
    if (path === '/reader-auth/state') return json(null)
    if (path === '/reader-auth/guest/allowance') return json({ remaining: 10, used: 0, freeCredits: 100 })
    if (path === '/reader-auth/guest/session') return json({ id: '70000000-0000-4000-a000-000000000001' })
    const info = path.match(/^\/api\/v1\/knowledge\/worlds\/([^/]+)(?:\/characters\/([^/]+))?$/)
    if (info) {
      const people = roster.filter(r => r.work === info[1])
      const person = info[2] ? people.find(r => r.slug === info[2]) : people[0]
      const work = { slug: person.work, title: person.title, href: '/work/' + person.work, intro: person.title,
        origin: 'external', edition_label: '动画' }
      if (info[2]) return json({ work, character: person.person, intro: person.person.role, appearances: [person.chapter],
        scene_previews: [], characterTopics: [] })
      const chapters = [...new Map(people.map(r => [r.episode, r.chapter])).values()].sort((a, b) => a.episode - b.episode)
      return json({ work, chapters, characters: people.map(r => r.person), scenes: [], storylines: [] })
    }
    const route = path.match(/^\/reader-auth\/roleplay\/([^/]+)\/([^/]+)(\/.*)?$/)
    if (route) {
      const [, work, chapter, suffix = ''] = route
      const people = roster.filter(r => r.work === work && r.chapter.slug === chapter)
      const { title: workTitle, episode, revision } = people[0]
      const entries = people.map(r => r.entry)
      const status = { episode, revision, status: 'aired', workTitle, title: people[0].chapter.title }
      if (suffix === '/status') {
        const preview = entries.find(e => e.character === searchParams.get('character'))
        const requested = searchParams.get('characters')?.split(',')
        return json({ ...status, characters: entries.map(e => e.character).filter(id => !requested || requested.includes(id)),
          characterAvailable: !!preview, preview: searchParams.get('preview') === '1' ? preview : undefined })
      }
      if (!suffix || suffix === '/confirm') return json({ ...status, watched: true, entries, sessions: [] })
      if (suffix === '/guess') return json({ guess: null })
      if (suffix === '/reveal') return json({ items: [] })
      if (suffix.startsWith('/sessions')) {
        let body = ''
        for await (const chunk of req) body += chunk
        const input = body && JSON.parse(body)
        if (suffix === '/sessions') {
          const entry = entries.find(e => e.id === input.scene)
          assert.equal(input.expectedCharacter, entry.character)
          assert.equal(input.expectedRevision, revision)
          sessions.set(input.id, { id: input.id, revision, entry, scene: entry.id, opening: entry.opening,
            revisionChanged: false, state: { mode: 'acting', turns: [] } })
          return json(sessions.get(input.id))
        }
        const session = sessions.get(suffix.split('/').at(-1))
        assert.ok(entries.includes(session.entry))
        if (input) {
          assert.equal(input.action, 'speak')
          writes.push(session.entry.character)
          const quiet = input.text === quietText
          session.state.turns.push({ id: input.id, text: input.text, mode: 'acting', mood: 'calm',
            answer: quiet ? '……' : '我听到了。', cue: quiet ? '安静地点了点头' : input.text === cueText ? '有点难过' : '' })
        }
        return json(session)
      }
    }
    throw new Error('Unexpected request ' + req.method + ' ' + path)
  } catch (err) {
    errors.push(String(err))
    res.writeHead(500).end()
  }
})

const stage = 'canvas[data-acrobat-stage]'
const button = '.folio-acrobat-bar > button:first-child'
const propIcon = button + ' img.folio-acrobat-icon'
const artByCharacter = new Map()
const snapshot = page => page.evaluate(() => window.__FOLIO_ACROBAT_DEBUG__.getSnapshot().actor)
const capture = async (page, name) => {
  if (output) await page.screenshot({ path: join(output, name + '.png') })
}

async function expectRoom(page, r) {
  await page.locator(stage + '[data-character="' + r.key + '"][data-acrobat-sprite="ready"]').waitFor()
  await page.waitForFunction(() => window.__FOLIO_COMPANION_METRICS__?.activeClocks === 1)
  const room = page.locator(stage)
  assert.equal(await room.count(), 1)
  assert.equal(await room.getAttribute('data-acrobat-theme'), 'basic-' + r.key)
  const background = await room.evaluate(el => ({
    setting: el.dataset.setting || null, artwork: getComputedStyle(el).backgroundImage.includes('url('),
  }))
  assert.deepEqual(background, { setting: r.setting ?? null, artwork: Boolean(r.setting) }, r.key + ' backdrop')
  const bounds = await room.boundingBox()
  assert.ok(bounds && bounds.height >= 142 && bounds.width > 200)
  for (const selector of ['.scene-compose textarea', '.scene-role']) {
    const box = await page.locator(selector).boundingBox()
    assert.ok(box && (bounds.x + bounds.width <= box.x + 1 || bounds.y + bounds.height <= box.y + 1),
      r.key + ' stage overlaps ' + selector)
  }
  await page.getByRole('textbox', { name: '想对' + r.credit + '说什么？' }).waitFor()
  assert.equal((await snapshot(page)).speech, '', r.key + ' inherited a bubble')
  assert.equal((await page.locator(button).innerText()).trim(), r.action, r.key + ' has the wrong interaction')
  if (r.key === genericKey) {
    assert.equal(await page.locator(propIcon).count(), 0, 'Generic room borrowed a prop')
    return
  }
  const icon = page.locator(propIcon)
  await icon.waitFor()
  assert.equal(await icon.getAttribute('alt'), '', 'The action name already describes the prop')
  const art = await icon.evaluate(async img => {
    await img.decode()
    const { width, height } = img.getBoundingClientRect()
    if (Math.min(width, height) < 20) throw new Error('Unreadable prop button ' + img.currentSrc)
    // Compare decoded pictures, so two URLs pointing at identical art still fail.
    // Use a CPU canvas throughout. Chrome can switch compositors between pages
    // and round translucent edge pixels differently in otherwise identical art.
    const sample = document.createElement('canvas')
    sample.width = sample.height = 40
    sample.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, 40, 40)
    return sample.toDataURL()
  })
  if (artByCharacter.has(r.key)) assert.ok(artByCharacter.get(r.key) === art, 'Changed prop for ' + r.key)
  else {
    assert.ok(![...artByCharacter.values()].includes(art), 'Reused prop for ' + r.key)
    artByCharacter.set(r.key, art)
  }
}

// Find the actual light bubble and ink on the canvas, without tying it to a
// particular y-coordinate. A label behind the toolbar does not count.
async function speech(page, prop = false) {
  const frame = await page.locator(stage).evaluate(async (canvas, { prop, propIcon }) => {
    const icon = prop && document.querySelector(propIcon)
    if (prop) {
      await icon.decode()
      window.__FOLIO_ACROBAT_DEBUG__.step(0.14)
    }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const actor = window.__FOLIO_ACROBAT_DEBUG__.getSnapshot().actor
    const rect = canvas.getBoundingClientRect()
    const bar = document.querySelector('.folio-acrobat-bar').getBoundingClientRect()
    const scale = canvas.width / rect.width
    const { data, width } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
    let rows = 0, ink = 0, underBar = 0, bottom = 0
    for (let y = 0; y < actor.y * 0.7 * scale; y++) {
      let light = 0, dark = 0
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4
        if (data[i + 3] < 200) continue
        if (x / scale + rect.x >= bar.x && y / scale + rect.y <= bar.bottom) underBar++
        if (data[i] > 170 && data[i + 1] > 170 && data[i + 2] > 170) light++
        else if (data[i] < 130 && data[i + 1] < 130 && data[i + 2] < 130) dark++
      }
      // Bright illustrated props can form a second group of light rows.
      if (light >= 28 * scale && (rows < 14 || y / scale <= bottom + 3)) {
        rows++
        ink += dark
        bottom = y / scale
      }
    }
    const result = { speech: actor.speech, rows, ink, underBar, distance: actor.y - bottom }
    if (!prop) return result

    // Match the button art below the bubble on either side of the actor.
    // Count each reference pixel only once. A flat tint or one particle
    // cannot substitute for the illustrated object, even as it rotates.
    const sample = document.createElement('canvas')
    sample.width = sample.height = Math.round(40 * scale)
    const ctx = sample.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(icon, 0, 0, sample.width, sample.height)
    const ref = ctx.getImageData(0, 0, sample.width, sample.height).data
    const bin = (p, i) => (p[i] >> 5) * 64 + (p[i + 1] >> 5) * 8 + (p[i + 2] >> 5)
    const colors = new Uint32Array(512)
    let opaque = 0, clear = 0, matched = 0, colored = 0
    for (let i = 0; i < ref.length; i += 4) {
      if (ref[i + 3] < 20) clear++
      if (ref[i + 3] < 200) continue
      opaque++
      colors[bin(ref, i)]++
    }
    for (let i = Math.ceil((bottom + 1) * scale) * width * 4; i < data.length; i += 4) {
      if (data[i + 3] < 200 || Math.abs(i / 4 % width / scale - actor.x) < 24) continue
      const key = bin(data, i)
      if (!colors[key]) continue
      colors[key]--
      matched++
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
      if (Math.max(r, g, b) - Math.min(r, g, b) > 20) colored++
    }
    return { ...result, opaque, clear, matched, colored }
  }, { prop, propIcon })
  assert.ok(frame.speech && frame.rows >= 14 && frame.ink > 20 && !frame.underBar, JSON.stringify(frame))
  assert.ok(frame.distance < 180, 'Bubble too far above the actor ' + JSON.stringify(frame))
  if (prop) {
    assert.ok(frame.opaque > 80 && frame.clear > 50, 'Missing transparent prop art ' + JSON.stringify(frame))
    assert.ok(frame.matched > frame.opaque * 0.5 && frame.colored > 8, 'No visible matching prop ' + JSON.stringify(frame))
  }
  return frame.speech
}

async function point(page) {
  return page.locator(stage).evaluate(canvas => {
    const { actor, viewport } = window.__FOLIO_ACROBAT_DEBUG__.getSnapshot()
    const rect = canvas.getBoundingClientRect()
    return { x: rect.left + actor.x * rect.width / viewport.width, y: rect.top + (actor.y - 36) * rect.height / viewport.height }
  })
}

// Sample the painted head before any bubble or prop appears. A fixed offset
// from the feet only exercises the body and misses scaling errors on phones.
async function tapHead(page, mobile) {
  const { x, y } = await page.locator(stage).evaluate(canvas => {
    const { actor, viewport } = window.__FOLIO_ACROBAT_DEBUG__.getSnapshot()
    const rect = canvas.getBoundingClientRect()
    const column = Math.round(actor.x * canvas.width / viewport.width)
    const pixels = canvas.getContext('2d').getImageData(column, 0, 1, canvas.height).data
    const top = pixels.findIndex((alpha, i) => i % 4 === 3 && alpha >= 200)
    if (top < 0) throw new Error('No visible actor at the stage center')
    return { x: rect.left + column * rect.width / canvas.width,
      y: rect.top + Math.floor(top / 4) * rect.height / canvas.height + 4 }
  })
  if (mobile) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  const text = (await snapshot(page)).speech
  assert.ok(text, 'Tapping the visible head should trigger a greeting')
  await page.evaluate(() => window.__FOLIO_ACROBAT_DEBUG__.step(1.8))
  return text
}

async function verifyCancelled(page) {
  const { x, y } = await point(page)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 15)
  await page.mouse.up()
  assert.equal((await snapshot(page)).speech, '', 'dragging across an actor must not activate it')
  const client = await page.context().newCDPSession(page)
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await point(page)] })
    await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
    assert.equal((await snapshot(page)).speech, '', 'cancelled touch triggered an interaction')
  } finally {
    await client.detach()
  }
}

async function interactions(page, r, mobile) {
  const primary = page.locator(button)
  if (mobile && r === cast[0]) await verifyCancelled(page)
  const greeting = await tapHead(page, mobile)
  // Interleave the two controls. A shared double-tap counter would repeat
  // the same pair of lines on both rounds.
  const props = [], taps = []
  const file = r.slug + '-' + page.viewportSize().width
  for (let i = 0; i < 2; i++) {
    if (mobile) await primary.tap()
    else await primary.click()
    props.push(await speech(page, true))
    if (i === 1) await capture(page, file + '-prop')
    const { x, y } = await point(page)
    if (mobile) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
    taps.push(await speech(page))
  }
  const lines = [...props, ...taps]
  assert.equal(taps[0], greeting, r.key + ' head and body should trigger the same greeting')
  assert.equal(new Set(lines).size, 4, r.key + ' ' + lines.join(' / '))
  await capture(page, file + '-actor')
  if (!mobile) {
    const more = page.getByRole('button', { name: '更多互动' })
    await more.press('Enter')
    await page.keyboard.press('Tab')
    const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label'))
    assert.match(await focused(), /^和.+打招呼$/)
    await page.keyboard.press('Enter')
    assert.equal(await focused(), '更多互动')
    assert.equal(await speech(page), taps[0])
    assert.equal(await page.locator('[data-acrobat-room] [role=status]').textContent(), taps[0])
  }
  return lines
}

async function conversation(page, r) {
  const before = writes.length
  const send = async text => {
    await page.locator('.scene-compose textarea').fill(text)
    await page.getByRole('button', { name: '发送', exact: true }).click()
  }
  await send('我想听听你的看法。')
  await page.getByText('我听到了。', { exact: true }).waitFor()
  await page.waitForFunction(key => window.__FOLIO_COMPANION_METRICS__.eventHistory.some(e => e.characterKey === key), r.key)
  assert.equal((await snapshot(page)).speech, '', 'turn delivery should not add a bubble')
  await page.locator(button).click()
  await speech(page)
  await send(quietText)
  await page.getByText('安静地点了点头').waitFor()
  await page.locator(stage + '[data-motion="quiet"]').waitFor()
  assert.equal(await page.locator('[data-acrobat-room] [role=status]').count(), 0)
  assert.equal(await page.getByRole('button', { name: r.action }).count(), 0)
  const { x, y } = await point(page)
  await page.mouse.click(x, y)
  assert.equal((await snapshot(page)).speech, '')
  assert.deepEqual(writes.slice(before), [r.entry.character, r.entry.character])
}

// A verified cue can quiet the room even when both lines of dialogue are neutral.
// The same decision must survive unmounting and reopening the stage, then expire.
async function quietContext(page, origin, params) {
  const r = cast[0]
  await page.goto(origin + r.person.href + '?' + params)
  await expectRoom(page, r)
  const before = writes.length
  const messages = [cueText, '我在听。', '你想先聊什么？', '今天有什么安排？']
  for (const [i, message] of messages.entries()) {
    await page.locator('.scene-compose textarea').fill(message)
    await page.getByRole('button', { name: '发送', exact: true }).click()
    await page.getByText('我听到了。', { exact: true }).nth(i).waitFor()
    const quiet = i < 3
    const check = async () => {
      await page.locator(stage).waitFor()
      assert.equal(await page.locator(stage).getAttribute('data-motion'), quiet ? 'quiet' : 'active', message)
      assert.equal(await page.getByRole('button', { name: r.action }).count(), quiet ? 0 : 1)
      assert.equal((await snapshot(page)).speech, '')
    }
    await check()
    await page.locator('.person-chat-modes button').last().click()
    await page.locator(stage).waitFor({ state: 'detached' })
    await page.locator('.person-chat-modes button').first().click()
    await check()
  }
  await page.locator(button).click()
  await speech(page, true)
  assert.deepEqual(writes.slice(before), messages.map(() => r.entry.character))
}

async function switchCharacters(page, origin, params) {
  const pair = cast.filter(r => r.work === 'dark-summoner-on-air-2026')
  assert.equal(pair.length, 2)
  await page.goto(origin + pair[0].chapter.href + '?' + params + '&roleplay=1#episode-roleplay')
  for (const r of [...pair, pair[0]]) {
    await page.getByRole('button', { name: '找' + r.credit + '聊聊' }).click()
    await expectRoom(page, r)
    const expected = results.find(item => item.key === r.key)
    await page.locator(button).click()
    assert.equal(await speech(page, true), expected.lines[0], r.key + ' resumed a stale interaction')
    await page.getByRole('button', { name: '换一幕聊聊' }).click()
    await page.locator(stage).waitFor({ state: 'detached' })
  }
}

async function missingProp(page, origin, params) {
  const r = cast[0]
  await page.goto(origin + r.person.href + '?' + params)
  await expectRoom(page, r)
  const url = await page.locator(propIcon).evaluate(img => img.currentSrc)
  await page.route(url, route => route.abort(), { times: 1 })
  await page.reload()
  await page.locator(stage + '[data-acrobat-sprite="ready"]').waitFor()
  await page.locator(propIcon + '[hidden]').waitFor({ state: 'attached' })
  await page.getByRole('button', { name: r.action }).click()
  assert.equal(await speech(page), results.find(item => item.key === r.key).lines[0])
  assert.equal(await page.locator('[data-acrobat-room] [role=status]').textContent(), (await snapshot(page)).speech)
}

let browser, page
try {
  if (output) mkdirSync(output, { recursive: true })
  await new Promise(resolve => service.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + service.address().port
  const params = new URLSearchParams({ companionAllow: 'manifest', companionManifest: origin + manifestPath })
  browser = await chromium.launch(CHROME_BIN ? { executablePath: CHROME_BIN } : {})
  for (const [width, height] of [[320, 568], [390, 844], [1280, 720], [1440, 900]]) {
    const mobile = width < 680
    page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
    page.setDefaultTimeout(8000)
    page.on('pageerror', error => errors.push(String(error)))
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    const observed = new Set()
    for (const r of roster) {
      await page.goto(origin + r.person.href + '?' + params)
      await expectRoom(page, r)
      assert.equal(await page.locator('.person-chat-card h1').innerText(), r.name)
      assert.equal(await page.locator('#character-intro .person-bio').textContent(), r.person.role)
      if (r.key === genericKey) continue
      const lines = await interactions(page, r, mobile)
      assert.ok(!observed.has(lines[0]), 'Repeated prop response for ' + r.key)
      observed.add(lines[0])
      const baseline = results.find(item => item.key === r.key)
      if (baseline) assert.deepEqual(lines, baseline.lines)
      if (mobile) await conversation(page, r)
      else {
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.locator(stage + '[data-motion="still"]').waitFor()
        assert.equal(await page.getByRole('button', { name: r.action }).count(), 0)
        assert.equal((await snapshot(page)).speech, '')
        assert.equal(await page.evaluate(() => window.__FOLIO_COMPANION_METRICS__.activeClocks), 0)
        await page.emulateMedia({ reducedMotion: 'no-preference' })
      }
      results.push({ width, height, key: r.key, name: r.name, credit: r.credit, role: r.person.role, setting: r.setting, label: r.action, lines })
      console.log('PASS', width, r.key, r.credit, r.action, lines.join(' / '))
    }
    assert.equal(observed.size, 18)
    await switchCharacters(page, origin, params)
    if (width === 1440) {
      assert.equal(writes.length, 72)
      await quietContext(page, origin, params)
      await missingProp(page, origin, params)
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  assert.equal(artByCharacter.size, 18)
  assert.equal(results.length, 72)
  assert.equal(writes.length, 76)
  if (output) writeFileSync(join(output, 'room-05.json'), JSON.stringify({ mode: cdn ? 'local CDN' : 'fixture', results }, null, 2))
  console.log('PASS ROOM-05', cdn ? 'local CDN' : 'fixture', '18 profiles, 4 viewports, 72 turns + 4 contextual quiet turns, silence, reduced motion, cancelled press, generic and role switching')
} catch (error) {
  console.error(page?.url(), errors, await page?.locator('body').innerText().catch(() => ''))
  if (page && !page.isClosed()) await capture(page, 'failure')
  throw error
} finally {
  await browser?.close()
  service.close()
}
