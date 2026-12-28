// Real, built Folio client. Only the HTTP responses are local. No production
// authentication, read tracking, model inference, or mutation is involved.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import assert from 'node:assert/strict'

const site = new URL('../../apps/web/dist/site/', import.meta.url)
const work = { slug: 'apothecary-diaries-s3-2026', title: '药屋少女的呢喃', edition_label: 'TV 动画',
  origin: 'external', work_id: '20000000-1000-4000-8000-000000000001', revision: 2,
  href: '/work/apothecary-diaries-s3-2026', intro: '花街出身的药师猫猫，卷入了后宫中的谜团。' }
const character = { slug: 'maomao', href: work.href + '/character/maomao', role: '回到花街的药师', name: '猫猫' }
const chapter = { slug: 'episode-12', episode: 12, label: '第 12 集', title: '第 12 集',
  href: work.href + '/chapter/episode-12', intro: '大广间散席后。' }
const world = { work, characters: [character], chapters: [chapter], scenes: [], storylines: [] }
const profile = { work, character, intro: work.intro, characterTopics: ['猫猫是怎么学会辨药的？'], appearances: [], scene_previews: [] }
// Public scene metadata and opening from episode 12, revision 2. All turns below
// are scripted for this demo. No reply is attributed to a live model.
const entry = {
  id: 'episode-conversation', label: '星空下的长椅', character: 'cast-941326814856', characterName: '猫猫',
  opening: '我刚从大广间出来，正想安静一会儿。壬氏也来了……你觉得我该继续听他说，还是先问问他找我有什么事？',
  prompt: '壬氏坐到你身边时，你会怎么回应他的闲聊？',
}
const status = { title: work.title + ' 第三季', episode: 12, status: 'aired', revision: 2 }
const sessionBase = '/reader-auth/roleplay/' + work.slug + '/' + chapter.slug
const knowledge = '/api/v1/knowledge/worlds/' + work.slug
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' }

export const prompts = [
  '老实交代，壬氏塞给你的那支簪子，你真打算拿去换牛黄？',
  '簪子先留着，我这儿刚好有一小包上好的曼陀罗干叶，拿故事来换？',
  '那他替你戴上时，你怎么没躲？',
]
export const choices = [prompts[2], '要是壬氏拿牛黄来赎呢？']
export const lines = [
  { stage: 'guarded', mood: 'guarded', cue: '半眯起眼，悄悄把袖口往里拢了拢。', answer: '牛黄可比簪子难得。\n……谁告诉你我还留着的？' },
  { stage: 'wavering', mood: 'warm', cue: '凑近嗅了嗅，眼睛一亮，嘴角怎么也压不住。', answer: '整片的？连叶脉都没断？\n……咳。你想听簪子的哪一段？' },
  { stage: 'wavering', mood: 'flustered', cue: '指尖碰了碰发间，移开视线。', answer: '我躲了。\n……第二次没躲的事，得再加一包。' },
]
export async function openScene() {
  const html = await readFile(new URL('index.html', site))
  const writes = [], errors = [], turns = []
  let session, pending
  const server = createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost')
    const json = body => res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body))
    try {
      if (req.method === 'GET') {
        if (pathname.startsWith('/assets/') && !pathname.includes('..')) {
          const body = await readFile(new URL('.' + pathname, site))
          return res.writeHead(200, { 'Content-Type': types[extname(pathname)] ?? 'application/octet-stream' }).end(body)
        }
        if (pathname === character.href) return res.writeHead(200, { 'Content-Type': types['.html'] }).end(html)
        if (pathname === '/favicon.ico') return res.writeHead(204).end()
        if (pathname === knowledge) return json(world)
        if (pathname === knowledge + '/characters/maomao') return json(profile)
        if (pathname === '/reader-auth/state') return json({ id: '19000000-1000-4000-a000-000000000011', pending: false, bookmarks: [], positions: [] })
        if (pathname === '/reader-auth/membership') return json({ enabled: false, plan: 'free', credits: 100, usedMicro: 0, orders: [], plans: [] })
        if (pathname === sessionBase + '/status') {
          if (searchParams.has('preview')) return json({ ...status, characterAvailable: true, preview: entry })
          return json({ ...status, characters: [entry.character] })
        }
        if (pathname === sessionBase) return json({ ...status, watched: true, entries: [entry], sessions: [] })
        if (session && pathname === sessionBase + '/sessions/' + session.id) return json(session)
      }
      if (req.method === 'POST') {
        const parts = []
        for await (const chunk of req) parts.push(chunk)
        const body = JSON.parse(Buffer.concat(parts))
        writes.push({ pathname, body })
        if (pathname === sessionBase + '/sessions') {
          assert.equal(body.scene, entry.id)
          assert.equal(body.expectedRevision, status.revision)
          assert.equal(body.expectedCharacter, entry.character)
          assert.ok(!session)
          session = { id: body.id, scene: entry.id, revision: status.revision, entry, opening: entry.opening,
            revisionChanged: false, state: { mode: 'acting', turns } }
          return json(session)
        }
        if (session && pathname === sessionBase + '/sessions/' + session.id + '/suggestions') {
          assert.equal(body.turnId, turns.at(-1)?.id)
          return json({ turnId: body.turnId, suggestions: choices })
        }
        if (session && pathname === sessionBase + '/sessions/' + session.id) {
          assert.equal(body.action, 'speak')
          assert.equal(body.text, prompts[turns.length])
          assert.ok(!pending && !turns.some(t => t.id === body.id))
          // The director releases the actual HTTP response at a specified frame.
          pending = () => {
            turns.push({ id: body.id, text: body.text, mode: 'acting', ...lines[turns.length] })
            json(session)
          }
          return
        }
      }
      throw Error(req.method + ' ' + pathname)
    } catch (error) {
      errors.push(error.message)
      res.writeHead(500).end()
    }
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  return {
    url: origin + character.href, origin, errors, writes, turns,
    respond() { assert.ok(pending, 'No matching request: ' + JSON.stringify({ errors, writes })); pending(); pending = undefined },
    async close() { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)) },
  }
}
