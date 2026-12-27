import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, begin, letterReady } from '../src/core/journey.ts'
import { artwork, entries, library, portal, source } from '../tools/pack.mjs'

const books = library()
const ferry = books.find(b => b.work === 'tidepost')
const chase = books.find(b => b.work === 'cowboy-bebop-tv')
const ferrySpec = entries.find(s => s.work === 'tidepost')
const chaseSpec = entries.find(s => s.work === 'cowboy-bebop-tv')

test('两本书各取指定章节、场景、段落和两名在场角色', () => {
  assert.equal(books.length, 2)
  for (const [book, id, block, cast] of [
    [ferry, 'tidepost/last-ferry/ferry-register', 'missing-ticket', ['mio', 'captain']],
    [chase, 'cowboy-bebop-tv/stray-dog-strut/chinatown-chase', 'chase', ['spike', 'ein']]
  ]) {
    assert.equal(book.id, id)
    assert.equal(book.block, block)
    const world = source(book.work)
    const scene = world.chapters.find(c => c.slug === book.chapter).scenes.find(s => s.slug === book.scene)
    assert.equal(book.excerpt, scene.text)
    assert.deepEqual(book.actors.map(a => a.slug), cast)
    const spec = entries.find(s => s.work === book.work)
    for (const actor of book.actors) {
      assert.equal(actor.name, world.people.find(p => p.slug === actor.slug).name)
      assert.equal(actor.key, [id, actor.slug].join('/') + '@' + spec.revision)
    }
  }
})

test('未知世界、空目录、重复入口和越界素材路径均被拒绝', () => {
  assert.throws(() => source('../unknown'), /Unsupported work/)
  assert.throws(() => library([]), /Empty or duplicate/)
  assert.throws(() => library([ferrySpec, { ...ferrySpec, revision: 2 }]), /duplicate/)
  for (const path of ['../mio.webp', '/art/mio.webp', 'a/../b.webp', 'a.webp?x', 'a.png', 'a%2Fb.webp']) {
    assert.throws(() => artwork(path), /Invalid art path/)
  }
})

test('导入拒绝世界错配、无效修订、章节歧义、场景串章、段落缺失或重复', () => {
  const world = source(ferry.work)
  assert.throws(() => portal(ferrySpec, source(chase.work)), /Incorrect world/)
  assert.throws(() => portal(ferrySpec, { ...world, schema: 2 }), /Incorrect world/)
  for (const revision of [0, -1, 1.5, '1', null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => portal({ ...ferrySpec, revision }, world), /revision/)
  }
  assert.throws(() => portal({ ...ferrySpec, scene: 'unstamped-letter' }, world), /slug/)
  const chapter = world.chapters.find(c => c.slug === ferry.chapter)
  assert.throws(() => portal(ferrySpec, { ...world, chapters: [...world.chapters, chapter] }), /ambiguous/)
  const block = chapter.blocks.find(b => b.key === ferry.block)
  chapter.blocks.push(block)
  assert.throws(() => portal(ferrySpec, world), /Unknown block/)
  chapter.blocks = chapter.blocks.filter(b => b.key !== ferry.block)
  assert.throws(() => portal(ferrySpec, world), /Unknown block/)
})

test('章节出场不等于场景出场，另核对角色重复、肖像和必要文案', () => {
  const world = source(chase.work)
  const chapter = world.chapters.find(c => c.slug === chase.chapter)
  assert.ok(chapter.cast.includes('jet'))
  assert.ok(!chapter.scenes.find(s => s.slug === chase.scene).cast.includes('jet'))
  const outsider = { ...chaseSpec.actors[0], slug: 'jet' }
  assert.throws(() => portal({ ...chaseSpec, actors: [outsider] }, world), /Offstage jet/)
  chapter.cast = chapter.cast.filter(slug => slug !== 'ein')
  assert.throws(() => portal(chaseSpec, world), /Offstage ein/)
  const actor = ferrySpec.actors[0]
  const withCast = actors => portal({ ...ferrySpec, actors }, source(ferry.work))
  assert.throws(() => withCast([]), /Invalid cast/)
  assert.throws(() => withCast([actor, actor]), /Invalid cast/)
  assert.throws(() => withCast([{ ...actor, portrait: 'captain.webp' }]), /Wrong portrait/)
  for (const field of ['moment', 'action', 'echo', 'token']) {
    assert.throws(() => withCast([{ ...actor, [field]: '  ' }]), /Missing text/)
  }
})

const open = () => advance(books, begin(books), { type: 'open' })
const visit = (state, book) => advance(books, state, { type: 'visit', id: book.id })
const meet = (state, actor) => advance(books, state, { type: 'meet', key: actor.key })
const act = (state, actor) => advance(books, state, { type: 'act', key: actor.key })
const leave = state => advance(books, state, { type: 'return' })
const back = state => advance(books, state, { type: 'back' })

for (const [first, second, index] of [[ferry, chase, 0], [chase, ferry, 1]]) {
  test('双向游玩 · 从' + first.title + '到' + second.title + '，每次行动仅收一枚书签', () => {
    let state = open()
    const keys = []
    for (const book of [first, second]) {
      const actor = book.actors[index]
      assert.equal(state.page.mode, 'shelf')
      const scene = visit(state, book)
      assert.equal(scene.page.mode, 'scene')
      assert.equal(scene.page.book.id, book.id)
      const meeting = meet(scene, actor)
      assert.equal(meeting.page.mode, 'meet')
      assert.equal(meeting.page.actor.slug, actor.slug)
      const echo = act(meeting, actor)
      assert.equal(echo.page.mode, 'echo')
      assert.deepEqual(meeting.collected, keys)
      keys.push(actor.key)
      assert.deepEqual(echo.collected, keys)
      assert.equal(letterReady(books, echo), keys.length === 2)
      assert.equal(act(echo, actor), echo)
      state = leave(echo)
      const replay = act(meet(visit(state, book), actor), actor)
      assert.equal(replay.page.mode, 'echo')
      assert.deepEqual(replay.collected, keys)
    }
    assert.equal(state.page.mode, 'shelf')
  })
}

test('同一作品两枚书签不能解锁跨作品来信，回退保留书签', () => {
  const [a, b] = ferry.actors
  const first = act(meet(visit(open(), ferry), a), a)
  const second = act(meet(back(first), b), b)
  assert.deepEqual(second.collected, [a.key, b.key])
  assert.equal(letterReady(books, second), false)
  const cover = back(back(back(second)))
  assert.equal(cover.page.mode, 'cover')
  assert.deepEqual(cover.collected, second.collected)
})

test('越级、串书、代替其他角色行动和未知指令不会推进或领奖', () => {
  const cover = begin(books), shelf = open(), scene = visit(shelf, ferry)
  const [a, b] = ferry.actors
  const meeting = meet(scene, a)
  assert.equal(visit(cover, ferry), cover)
  assert.equal(advance(books, shelf, { type: 'visit', id: 'missing' }), shelf)
  assert.equal(meet(shelf, a), shelf)
  assert.equal(meet(scene, chase.actors[0]), scene)
  assert.equal(act(scene, a), scene)
  assert.equal(act(meeting, b), meeting)
  assert.equal(act(meeting, chase.actors[0]), meeting)
  assert.equal(visit(meeting, chase), meeting)
  assert.equal(advance(books, meeting, { type: 'collect', key: a.key }), meeting)
  assert.equal(back(meeting).page.mode, 'scene')
  assert.equal(leave(scene).page.mode, 'shelf')
  assert.deepEqual(leave(meeting).collected, [])
})

test('损坏和未知版本存档从封面开始，合法键去重并保留顺序', () => {
  for (const raw of [null, '', '{', 'null', '[]', '{"version":2,"collected":[]}', '{"version":1,"collected":false}',
    JSON.stringify({ version: '1', collected: [ferry.actors[0].key] })]) {
    assert.deepEqual(begin(books, raw), { page: { mode: 'cover' }, collected: [] })
  }
  const a = ferry.actors[0].key, b = chase.actors[0].key
  const raw = JSON.stringify({ version: 1, page: { mode: 'echo' }, collected: [b, 1, a, b, null, {}, 'alien', a] })
  assert.deepEqual(begin(books, raw), { page: { mode: 'cover' }, collected: [b, a] })
})

test('修订或撤回只让相关作品的旧书签失效', () => {
  const a = ferry.actors[0].key, b = chase.actors[1].key
  const raw = JSON.stringify({ version: 1, collected: [a, b] })
  assert.equal(letterReady(books, begin(books, raw)), true)
  for (const catalog of [library([{ ...ferrySpec, revision: ferrySpec.revision + 1 }, chaseSpec]), library([chaseSpec])]) {
    const restored = begin(catalog, raw)
    assert.deepEqual(restored.collected, [b])
    assert.equal(letterReady(catalog, restored), false)
  }
})
