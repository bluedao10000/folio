import assert from 'node:assert/strict'
import test from 'node:test'
import { distance, maps, walkable } from '../src/rpg/maps.ts'
import { route, slide } from '../src/rpg/navigation.ts'
import { initial, interact, objective, resume, returnFromCourt, transfer, visibleSpots } from '../src/rpg/story.ts'
import { bowl, loadCourt, quiet, saveCourt, traces, wick } from '../src/rain/scene.ts'
import { balance, bind, expose, lines } from '../src/rpg/night.ts'

const encode = trip => JSON.stringify({ version: 1, ...trip })
const restore = trip => resume(encode(trip))
const target = trip => objective(trip)[0]
const contains = (trip, id) => visibleSpots(trip).some(spot => spot.id === id)

// Start each subsequent trip from the reachable feet, never from an NPC's centre.
function approach(map, from, spot, source) {
  const walk = point => walkable(map, point)
  const radius = spot.radius ?? 94
  const label = [map, source, spot.id].join(' → ')
  assert.ok(walk(from), label)
  let feet = from
  for (const step of route(from, spot, walk, radius)) {
    assert.ok(walk(step), label)
    feet = slide(feet, { x: step.x - feet.x, y: step.y - feet.y }, walk)
    assert.ok(walk(feet), label)
  }
  assert.ok(distance(feet, spot) <= radius, label + ' 相距 ' + distance(feet, spot))
  return feet
}

const locations = {
  library: ['pharmacy', 'harbor', 'alley', 'keeper', 'desk', 'chest'],
  harbor: ['mio', 'captain', 'ticket', 'bench', 'exit'],
  alley: ['dog', 'lamp', 'traveler', 'stall', 'exit']
}
for (const [map, ids] of Object.entries(locations)) {
  test(map + ' 出生点可步行，所有交互点从出生点及其他交互落点均可达', () => {
    const { spawn, spots } = maps[map]
    assert.ok(walkable(map, spawn))
    assert.deepEqual(spots.map(s => s.id).sort(), [...ids].sort())
    for (const spot of spots) {
      const feet = approach(map, spawn, spot, 'spawn')
      for (const other of spots) {
        if (spot.id !== other.id) approach(map, feet, other, spot.id)
      }
    }
  })
}

function visit(trip, id) {
  const spot = visibleSpots(trip).find(s => s.id === id)
  assert.ok(spot, trip.map + ' 找不到 ' + id)
  trip.feet = approach(trip.map, trip.feet, spot, '当前位置')
  assert.deepEqual(restore(trip), trip)
  const reply = interact(trip, id)
  assert.deepEqual(restore(trip), trip)
  assert.ok(contains(trip, target(trip)), '任务目标应可见')
  return reply
}

// Play the actual courtyard instead of granting the third stamp in fixtures.
function openCourt(trip) {
  assert.equal(visit(trip, 'pharmacy'), null)
  assert.equal(trip.inCourt, true)
  assert.equal(trip.map, 'library')
  return loadCourt(trip.court)
}
function tapCourt(run, point, reached) {
  run.tap(point)
  for (let frame = 0; frame < 480 && !reached(); frame++) run.step(1 / 60, quiet)
  assert.ok(reached(), '药院中断于 ' + run.stage)
}
function borrowLight(run) {
  assert.equal(run.stage, 'meet')
  tapCourt(run, run.dog, () => run.stage === 'borrow' && !run.petting)
  tapCourt(run, wick, () => run.stage === 'trace')
}
function collectSeed(run) {
  tapCourt(run, run.mark, () => run.stage === 'lure')
  tapCourt(run, bowl, () => run.stage === 'home')
}
function returnWithLetter(trip, run) {
  tapCourt(run, run.maomao, () => run.stage === 'together')
  assert.equal(trip.flags.seed, false)
  assert.equal(returnFromCourt(trip, run), true)
  assert.equal(trip.inCourt, false)
  assert.equal(trip.flags.seed, true)
  assert.equal(trip.flags.bloom, false)
  assert.equal(target(trip), 'keeper')
  const returned = encode(trip)
  assert.equal(returnFromCourt(trip, run), false)
  assert.equal(encode(trip), returned)
  assert.deepEqual(restore(trip), trip)
}
function playMoon(trip) {
  const run = openCourt(trip)
  borrowLight(run)
  collectSeed(run)
  returnWithLetter(trip, run)
  const reply = visit(trip, 'keeper')
  assert.match(reply.reward, /月露花印/)
  assert.equal(trip.flags.bloom, true)
  return reply
}

test('月窗书架是第一站，交还金籽后带花笺回馆盖印，回程能走到每个书架', () => {
  const trip = initial()
  assert.equal(target(trip), 'pharmacy')
  assert.match(objective(trip)[1], /药屋/)
  assert.equal(visit(trip, 'keeper').reward, undefined)
  const run = openCourt(trip)
  assert.equal(interact(trip, 'keeper'), null)
  for (const id of ['pharmacy', 'harbor', 'alley', 'exit']) assert.equal(transfer(trip, id), false)
  borrowLight(run)
  collectSeed(run)
  returnWithLetter(trip, run)
  assert.deepEqual(trip.feet, { x: 768, y: 483 })
  for (const spot of maps.library.spots) approach('library', trip.feet, spot, 'pharmacy')
  const shelf = maps.library.spots.find(spot => spot.id === 'pharmacy')
  assert.ok(distance(trip.feet, shelf) > shelf.radius, '落点应在传送圈外')
  assert.match(visit(trip, 'keeper').reward, /月露花印/)
  assert.equal(trip.flags.bloom, true)
  assert.equal(trip.flags.done, false)
  assert.equal(target(trip), 'desk')
})

test('药院查错线索后可回书局换书，入碟未交还也能跨读档继续', () => {
  let trip = initial()
  let run = openCourt(trip)
  borrowLight(run)
  tapCourt(run, traces[0], () => run.studied.has(0))
  assert.equal(run.stage, 'trace')
  assert.equal(returnFromCourt(trip, run), false)
  assert.equal(trip.inCourt, false)
  assert.equal(trip.flags.seed, false)
  assert.equal(target(trip), 'pharmacy')
  assert.match(objective(trip)[1], /继续/)
  assert.equal(visit(trip, 'keeper').reward, undefined)
  for (const id of ['harbor', 'ticket', 'exit']) visit(trip, id)
  trip = restore(trip)
  run = openCourt(trip)
  assert.equal(run.stage, 'trace')
  assert.deepEqual([...run.studied], [0])
  assert.equal(run.pets, 1)
  collectSeed(run)
  trip.court = saveCourt(run)
  trip = restore(trip)
  assert.equal(trip.inCourt, true)
  run = loadCourt(trip.court)
  assert.equal(run.stage, 'home')
  assert.equal(returnFromCourt(trip, run), false)
  assert.equal(trip.flags.seed, false)
  assert.equal(trip.inCourt, false)
  assert.equal(trip.flags.ticket, true)
  run = openCourt(trip)
  assert.equal(run.stage, 'home')
  returnWithLetter(trip, run)
  assert.equal(trip.flags.ticket, true)
})

test('回访完成的药院不重复领花笺或花印，小狗的点心也被记住', () => {
  let trip = initial()
  playMoon(trip)
  const progress = { ...trip.flags }
  for (const fed of [false, true]) {
    trip = restore(trip)
    const run = openCourt(trip)
    assert.equal(run.stage, 'together')
    assert.equal(run.rewarded, fed)
    run.tap(run.maomao)
    assert.equal(run.rewarded, true)
    assert.equal(run.treating, !fed)
    assert.equal(returnFromCourt(trip, run), false)
    assert.equal(trip.inCourt, false)
    assert.equal(visit(trip, 'keeper').reward, undefined)
    assert.deepEqual(trip.flags, progress)
    assert.equal(target(trip), 'desk')
  }
})

test('先完成另外两本书仍需找回金籽，最后一次找汐同时获得花印和馆印', () => {
  const trip = initial()
  for (const id of ['harbor', 'ticket', 'captain', 'exit', 'alley', 'dog', 'traveler', 'exit']) visit(trip, id)
  assert.equal(trip.flags.sailed && trip.flags.found, true)
  assert.equal(target(trip), 'pharmacy')
  assert.equal(visit(trip, 'keeper').reward, undefined)
  assert.equal(trip.flags.done, false)
  assert.match(playMoon(trip).reward, /馆印/)
  assert.equal(trip.flags.done, true)
  assert.equal(visit(restore(trip), 'keeper').reward, undefined)
})

test('双界通关老存档保留馆印和秘密箱，补玩药院只发新增的花印', () => {
  const oldFlags = { asked: true, ticket: true, sailed: true, dog: true, lit: false, found: true,
    shell: true, petal: true, chest: true, done: true }
  const trip = restore({ map: 'library', feet: { x: 380, y: 478 }, flags: oldFlags })
  assert.deepEqual(trip.flags, { ...oldFlags, seed: false, bloom: false })
  assert.equal(trip.inCourt, false)
  assert.equal(target(trip), 'pharmacy')
  assert.equal(visit(trip, 'chest').reward, undefined)
  assert.doesNotMatch(playMoon(trip).reward, /馆印/)
  assert.deepEqual(trip.flags, { ...oldFlags, seed: true, bloom: true })
  assert.equal(visit(restore(trip), 'keeper').reward, undefined)
})

test('读档不让错误的药院标记覆盖港口位置，损坏的药院书签不会凭空发花笺', () => {
  const trip = initial()
  visit(trip, 'harbor')
  visit(trip, 'ticket')
  const restored = restore({ ...trip, inCourt: true, court: { stage: 'together' } })
  assert.equal(restored.map, 'harbor')
  assert.equal(restored.inCourt, false)
  assert.deepEqual(restored.feet, trip.feet)
  assert.equal(target(restored), 'captain')
  visit(restored, 'exit')
  const run = openCourt(restored)
  assert.equal(run.stage, 'meet')
  assert.equal(returnFromCourt(restored, run), false)
  assert.equal(restored.flags.seed, false)
  assert.equal(restored.flags.ticket, true)
})

test('书架和出口双向传送，两个回程落点均可继续探索书局', () => {
  for (const map of ['harbor', 'alley']) {
    const trip = initial()
    assert.equal(transfer(trip, 'exit'), false)
    assert.equal(visit(trip, map), null)
    assert.equal(trip.map, map)
    assert.deepEqual(trip.feet, maps[map].spawn)
    assert.equal(transfer(trip, map === 'harbor' ? 'alley' : 'harbor'), false)
    assert.equal(visit(trip, 'exit'), null)
    assert.equal(trip.map, 'library')
    assert.deepEqual(trip.feet, { x: map === 'harbor' ? 380 : 1175, y: 478 })
    for (const spot of maps.library.spots) approach('library', trip.feet, spot, map)
  }
})

test('先拾票再问阿澪，任务保持交票，船票与通关奖励不会重复发放', () => {
  const trip = initial()
  assert.equal(interact(trip, 'ticket'), null)
  visit(trip, 'harbor')
  assert.equal(target(trip), 'mio')
  assert.ok(visit(trip, 'ticket').reward)
  assert.equal(contains(trip, 'ticket'), false)
  assert.equal(interact(trip, 'ticket'), null)
  assert.equal(target(trip), 'captain')
  visit(trip, 'mio')
  assert.equal(target(trip), 'captain')
  assert.ok(visit(trip, 'captain').reward)
  assert.equal(target(trip), 'exit')
  assert.equal(visit(trip, 'captain').reward, undefined)
})

test('可以先点灯，单独见旅人不能交差，找到狗后不必再点灯', () => {
  const trip = initial()
  visit(trip, 'alley')
  assert.ok(visit(trip, 'lamp').reward)
  assert.equal(visit(trip, 'lamp').reward, undefined)
  assert.equal(visit(trip, 'traveler').reward, undefined)
  assert.equal(trip.flags.found, false)
  assert.equal(target(trip), 'dog')
  assert.ok(visit(trip, 'dog').reward)
  assert.equal(contains(trip, 'dog'), false)
  assert.equal(interact(trip, 'dog'), null)
  assert.equal(target(trip), 'traveler')
  assert.ok(visit(trip, 'traveler').reward)
  assert.equal(visit(trip, 'traveler').reward, undefined)
  assert.equal(target(trip), 'exit')
})

test('带狗可直接见旅人，未点灯的进度可恢复', () => {
  const trip = initial()
  visit(trip, 'alley')
  visit(trip, 'dog')
  assert.equal(target(trip), 'lamp')
  assert.ok(visit(trip, 'traveler').reward)
  assert.equal(trip.flags.lit, false)
  assert.equal(target(restore(trip)), 'exit')
})

test('中途换书再读档，两个世界分别记住已拾船票和已入队的小狗', () => {
  let trip = initial()
  playMoon(trip)
  for (const id of ['harbor', 'mio', 'ticket', 'exit', 'alley', 'dog', 'exit']) visit(trip, id)
  trip = restore(trip)
  visit(trip, 'harbor')
  assert.equal(target(trip), 'captain')
  assert.equal(contains(trip, 'ticket'), false)
  for (const id of ['captain', 'exit', 'alley']) visit(trip, id)
  assert.equal(target(trip), 'lamp')
  assert.equal(contains(trip, 'dog'), false)
  for (const id of ['traveler', 'exit', 'keeper']) visit(trip, id)
  assert.equal(trip.flags.done, true)
  assert.equal(trip.flags.chest, false)
})

for (const worlds of [['harbor', 'alley'], ['alley', 'harbor']]) {
  test(worlds.join(' → ') + ' 中途读档后可通关，两枚信物只开一次秘密箱', () => {
    let trip = initial()
    playMoon(trip)
    assert.equal(visit(trip, 'desk').archive, true)
    assert.equal(visit(trip, 'chest').reward, undefined)
    for (const [index, world] of worlds.entries()) {
      visit(trip, world)
      if (world === 'harbor') {
        assert.equal(visit(trip, 'captain').reward, undefined)
        assert.equal(target(trip), 'ticket')
        visit(trip, 'ticket')
        visit(trip, 'captain')
        assert.ok(visit(trip, 'bench').reward)
        assert.equal(visit(trip, 'bench').reward, undefined)
      } else {
        visit(trip, 'dog')
        visit(trip, 'lamp')
        visit(trip, 'traveler')
        assert.ok(visit(trip, 'stall').reward)
        assert.equal(visit(trip, 'stall').reward, undefined)
      }
      visit(trip, 'exit')
      trip = restore(trip)
      if (index === 0) {
        assert.equal(target(trip), 'desk')
        assert.ok(contains(trip, worlds[1]))
        assert.equal(visit(trip, 'keeper').reward, undefined)
        assert.equal(visit(trip, 'chest').reward, undefined)
        assert.equal(trip.flags.done, false)
        assert.equal(trip.flags.chest, false)
      }
    }
    assert.equal(target(trip), 'desk')
    assert.ok(visit(trip, 'keeper').reward)
    assert.equal(trip.flags.done, true)
    assert.equal(visit(trip, 'keeper').reward, undefined)
    assert.equal(target(trip), 'desk')
    assert.equal(trip.night.binding, null)
    assert.ok(visit(trip, 'chest').reward)
    assert.equal(trip.flags.chest, true)
    assert.equal(visit(restore(trip), 'chest').reward, undefined)
  })
}

for (const binding of ['loan', 'keep']) {
  test(binding + ' · 首次交笺和已拿馆印的旧存档均能补完打烊，过程中可读档', () => {
    for (const imported of [false, true]) {
      let trip = initial()
      playMoon(trip)
      if (imported) {
        for (const id of ['harbor', 'ticket', 'captain', 'bench', 'exit', 'alley', 'dog', 'traveler', 'stall', 'exit']) visit(trip, id)
        assert.match(visit(trip, 'keeper').reward, /馆印/)
        const { night, ...beforeChapter } = trip
        trip = restore(beforeChapter)
        assert.deepEqual(trip.night, night)
        assert.ok(trip.flags.done)
      }
      assert.equal(target(trip), 'desk')
      visit(trip, 'desk')
      for (const mark of lines) {
        assert.ok(expose(trip.night, mark))
        assert.deepEqual(restore(trip), trip)
      }
      assert.ok(bind(trip.night, binding))
      trip = restore(trip)
      assert.equal(balance(trip.night), binding === 'loan' ? 4 : 1)
      assert.equal(target(trip), 'harbor')
      visit(trip, 'harbor')
      if (!imported) {
        assert.equal(contains(trip, 'signal'), false)
        for (const id of ['mio', 'ticket', 'captain']) {
          assert.equal(target(trip), id)
          visit(trip, id)
        }
      }
      assert.equal(target(trip), 'signal')
      assert.match(objective(trip)[1], binding === 'loan' ? /引航灯/ : /纸船/)
      assert.equal(visit(trip, 'signal'), null)
      assert.equal(balance(trip.night), 1)
      assert.equal(contains(trip, 'signal'), false)
      assert.equal(target(trip), 'exit')
      visit(trip, 'exit')
      assert.equal(target(trip), 'keeper')
      assert.equal(contains(trip, 'sign'), false)
      assert.doesNotMatch(visit(trip, 'keeper').reward, /馆印/)
      assert.equal(target(trip), 'sign')
      trip = restore(trip)
      assert.equal(visit(trip, 'sign'), null)
      assert.equal(trip.night.shared, true)
      assert.equal(contains(trip, 'sign'), false)
      assert.equal(target(trip), imported ? 'chest' : 'alley')
      if (!imported) {
        for (const id of ['alley', 'dog', 'lamp', 'traveler', 'exit']) visit(trip, id)
        assert.equal(target(trip), 'keeper')
        assert.match(visit(trip, 'keeper').reward, /馆印/)
      }
      assert.equal(visit(trip, 'keeper').reward, undefined)
      assert.equal(restore(trip).flags.done, true)
    }
  })
}

test('秘密箱独立于主线，允许只收集两件信物', () => {
  const trip = initial()
  for (const id of ['harbor', 'bench', 'exit', 'alley', 'stall', 'exit']) visit(trip, id)
  assert.ok(visit(trip, 'chest').reward)
  assert.equal(trip.flags.done, false)
  assert.equal(trip.flags.seed, false)
  assert.equal(target(trip), 'pharmacy')
})

test('损坏的存档、错误版本、非法地图均从书局开始', () => {
  for (const raw of [null, '', '{', 'null', '{}', encode({ ...initial(), version: 2, map: 'harbor' })]) {
    assert.deepEqual(resume(raw), initial())
  }
  for (const map of ['unknown', '__proto__', 'constructor', null, 1, {}, ['harbor']]) {
    assert.deepEqual(restore({ map, flags: { ticket: true } }), initial(), JSON.stringify(map))
  }
})

test('越界、不可走、非法坐标退回所属地图出生点，保留合法进度', () => {
  for (const [map, layout] of Object.entries(maps)) {
    const npc = layout.spots.find(s => s.role && s.role !== 'dog')
    for (const feet of [null, {}, { x: '20', y: 600 }, { x: -1, y: 500 }, { x: 768, y: 1100 }, { x: npc.x, y: npc.y }]) {
      const restored = restore({ map, feet, flags: { ticket: true, sailed: true } })
      assert.equal(restored.map, map)
      assert.deepEqual(restored.feet, layout.spawn)
      assert.equal(restored.flags.sailed, true)
    }
  }
})

test('恢复时清除缺少前置条件的奖励，非布尔值不能解锁剧情', () => {
  const trip = restore({ ...initial(), flags: {
    seed: 'true', bloom: true, asked: 1, ticket: 'true', sailed: true, dog: {}, found: true, done: true, chest: true, shell: true
  } })
  assert.deepEqual(trip.flags, { ...initial().flags, shell: true })
})

test('损坏的借书簿只能恢复有前置依据的夜间进度', () => {
  const flags = { seed: true, bloom: true, ticket: true, sailed: true }
  const night = { ink: 7, binding: 'loan', sent: true, promised: true, shared: true }
  const read = (changes, progress) => restore({
    ...initial(), flags: { ...flags, ...progress }, night: { ...night, ...changes }
  }).night
  assert.deepEqual(read({}, { seed: false }), initial().night)
  for (const ink of [-1, 8, 2.5, '7']) assert.deepEqual(read({ ink }), initial().night)
  assert.deepEqual(read({ ink: 3 }), { ...initial().night, ink: 3 })
  assert.deepEqual(read({ binding: 'other' }), { ...initial().night, ink: 7 })
  assert.deepEqual(read({}, { ticket: false }), { ...night, sent: false, promised: false, shared: false })
  assert.deepEqual(read({ promised: 'true' }), { ...night, promised: false, shared: false })
  assert.deepEqual(read({ shared: 1 }), { ...night, shared: false })
})
