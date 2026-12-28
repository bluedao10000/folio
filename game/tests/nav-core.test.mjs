import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { navigation } from '../src/navigation/runtime.ts'
import { loadNavigationAsset } from '../tools/navigation-asset.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { route as legacyRoute, slide as legacySlide } from '../src/rpg/navigation.ts'
import { maps, terrain, walkable as rpgWalkable } from '../src/rpg/maps.ts'
import { portObject } from '../src/rpg/night.ts'
import {
  COURT_LAMP,
  terrainAlley,
  terrainHarbor,
  terrainLibrary,
  walkCourt,
} from '../src/navigation/rules.ts'
import { createB } from '../src/navigation/optimized.ts'
import { createC } from '../src/navigation/wasm.ts'
import { RainRun, along, bowl, lamp, quiet, road, traces, wick } from '../src/rain/scene.ts'

// Boundaries and row-major walkability bytes from the original maps at 7e1906ef.
// Independent of rules.ts, so a shared mistake in the generator and TS fails here.
const NPC_HALF_WIDTH = 35, NPC_HALF_HEIGHT = 21
const COURT_LAMP_HALF_WIDTH = 29, COURT_LAMP_HALF_HEIGHT = 19
const originalMap = {
  library: '1710dd640a5858934dfaad2a4f28574c420c44e9cd550fd8211dbb6a84826e92',
  harbor: '657f60cb45450af23b4b2922f698fe1d048b93b74f63d9516d618fc019286a44',
  alley: '93d0d9470be9df119f3a2140c2cc880b7115aa33aceb0860e58b715f7c423ad9',
  court: 'd760616fd5c222ceb6d747197e178cc680509e74b2f4e14184cce40af2f3b2cc',
}

const MAP_IDS = ['library', 'harbor', 'alley', 'court']

function createLegacyA() {
  const checks = {
    library: p => rpgWalkable('library', p),
    harbor: p => rpgWalkable('harbor', p),
    alley: p => rpgWalkable('alley', p),
    court: road,
  }
  return {
    walkable: (map, p) => checks[map](p),
    route: (map, start, goal, r) => legacyRoute(start, goal, checks[map], r),
    slide: (map, start, delta) => legacySlide(start, delta, checks[map]),
  }
}

function buildCases() {
  const rows = []
  const add = (map, group, start, goal, r = 0) => {
    rows.push({ map, group, start: { x: start.x, y: start.y }, goal: { x: goal.x, y: goal.y }, r })
  }
  const radius = s => Math.min(s.radius ?? 94, 76)
  for (const [map, { spawn, spots }] of Object.entries(maps)) {
    for (const s of spots) {
      add(map, 'spot', spawn, s, radius(s))
      const feet = legacyRoute(spawn, s, p => rpgWalkable(map, p), radius(s)).at(-1) ?? spawn
      for (const t of spots) if (s !== t) add(map, 'spot', feet, t, radius(t))
      if (s.id === 'captain') {
        for (const binding of ['loan', 'keep']) {
          const signal = portObject({ binding })
          add(map, 'story', feet, signal, Math.min(111, signal.reach))
        }
      }
    }
  }
  add('library', 'story', maps.library.spawn, { x: 334, y: 614 }, 76)
  const courtSpawn = new RainRun(0).player
  for (const [map, { spawn }] of Object.entries({ ...maps, court: { spawn: { x: courtSpawn.x, y: courtSpawn.y } } })) {
    for (let x = 64; x < 1536; x += 128) {
      for (let y = 64; y < 1024; y += 128) {
        const p = { x, y }
        const free = map === 'court' ? road(p) : rpgWalkable(map, p)
        add(map, free ? 'free' : 'blocked', spawn, p)
      }
    }
  }
  assert.equal(rows.length, 473)

  const addEdge = (map, x, y, gx, gy, r = 0) => {
    rows.push({ map, group: 'edge', start: { x, y }, goal: { x: gx, y: gy }, r })
  }
  for (const r of [0, 61.99, 62, 111]) addEdge('harbor', 682, 380, 682, 204, r)
  addEdge('court', 1000, 535, 1080, 535, 7)
  addEdge('court', 1000.37, 535.4, 1080, 535, 7)
  addEdge('court', 1017, 516, 1018, 517)
  addEdge('alley', 1200, 500, 369, 517, 76)
  for (const m of MAP_IDS) {
    const { x, y } = m === 'court' ? { x: 645, y: 615 } : maps[m].spawn
    for (const r of [-1, Infinity, NaN, 8]) addEdge(m, x, y, x + 8, y, r)
    addEdge(m, x, y, 1536, 0)
    addEdge(m, 0, 0, x, y)
    addEdge(m, x, y, NaN, y)
    addEdge(m, x, y, x, y)
    const valid = p => (m === 'court' ? road(p) : rpgWalkable(m, p))
    let seed = 73591
    const next = n => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) * n) / 2 ** 32
    for (let i = 0; i < 64; i++) {
      let a
      do {
        a = { x: next(1536), y: next(1024) }
      } while (!valid(a))
      addEdge(m, a.x, a.y, next(1536), next(1024), [0, 0, 7, 76][i % 4])
    }
  }
  return rows
}

function playCourtSeeds(Game, ref) {
  return [0, 1, 2].map(seed => {
    const run = new Game(seed)
    const frames = []
    function tap(point, done) {
      run.tap(point)
      let n = 0
      while (!done() && n < 480) {
        run.step(1 / 60, quiet)
        assert.ok(ref.walkable('court', run.player) && ref.walkable('court', run.dog))
        frames.push([
          run.stage,
          run.player.x,
          run.player.y,
          run.dog.x,
          run.dog.y,
          run.player.action,
          run.dog.action,
          run.seed?.x,
          run.seed?.y,
        ])
        n++
      }
      assert.ok(done(), `stuck at ${run.stage}`)
    }
    tap(along(run.dog, 0, -32), () => run.stage === 'borrow' && !run.petting)
    tap(wick, () => run.stage === 'trace' && !run.fly)
    tap(traces[seed], () => run.stage === 'lure')
    tap(bowl, () => run.stage === 'home')
    tap(run.maomao, () => run.stage === 'together')
    return frames
  })
}

const wasmBytes = await loadNavigationAsset()
const engineA = createLegacyA()
const engineB = createB()
const engineC = await createC(wasmBytes)

const auditSummary = {
  wasmBytes: wasmBytes.byteLength,
  engines: {},
}

test('NPCs, dog and courtyard lamp use the same collision boundaries', () => {
  assert.deepEqual(lamp, COURT_LAMP)
  assert.equal(road({ x: 645, y: 615 }), walkCourt(645, 615))
  assert.equal(terrain('library', maps.library.spawn), terrainLibrary(maps.library.spawn.x, maps.library.spawn.y))
  assert.equal(terrain('harbor', maps.harbor.spawn), terrainHarbor(maps.harbor.spawn.x, maps.harbor.spawn.y))
  assert.equal(terrain('alley', maps.alley.spawn), terrainAlley(maps.alley.spawn.x, maps.alley.spawn.y))

  // Real non-dog NPCs block within half-extents; dog in alley does not block; exact boundary is clear.
  for (const region of ['library', 'harbor', 'alley']) {
    for (const s of maps[region].spots) {
      if (!s.role) continue
      const blocked = s.role !== 'dog'
      assert.equal(engineA.walkable(region, s), !blocked)
      assert.equal(engineB.walkable(region, s), !blocked)
      assert.equal(engineC.walkable(region, s), !blocked)
      if (blocked) {
        const edgeX = { x: s.x + NPC_HALF_WIDTH, y: s.y }
        const insideX = { x: s.x + NPC_HALF_WIDTH - 0.0001, y: s.y }
        const edgeY = { x: s.x, y: s.y + NPC_HALF_HEIGHT }
        const insideY = { x: s.x, y: s.y + NPC_HALF_HEIGHT - 0.0001 }
        for (const p of [edgeX, insideX, edgeY, insideY]) {
          const expected = engineA.walkable(region, p)
          assert.equal(engineB.walkable(region, p), expected)
          assert.equal(engineC.walkable(region, p), expected)
        }
      }
    }
  }

  // Court lamp boundary checks
  for (const p of [
    COURT_LAMP,
    { x: COURT_LAMP.x - COURT_LAMP_HALF_WIDTH, y: COURT_LAMP.y },
    { x: COURT_LAMP.x - COURT_LAMP_HALF_WIDTH + 0.0001, y: COURT_LAMP.y },
    { x: COURT_LAMP.x, y: COURT_LAMP.y - COURT_LAMP_HALF_HEIGHT },
    { x: COURT_LAMP.x, y: COURT_LAMP.y - COURT_LAMP_HALF_HEIGHT + 0.0001 },
  ]) {
    const expected = engineA.walkable('court', p)
    assert.equal(engineB.walkable('court', p), expected)
    assert.equal(engineC.walkable('court', p), expected)
  }
})

test('Wasm module has zero JS imports and enforces status and error checks', async () => {
  const mod = await WebAssembly.compile(wasmBytes)
  assert.deepEqual(WebAssembly.Module.imports(mod), [])
  const exported = new Set(WebAssembly.Module.exports(mod).map(e => e.name))
  for (const sym of ['memory', 'blood_alloc', 'blood_free', 'nav_workspace_size', 'nav_init', 'nav_walkable', 'nav_slide', 'nav_route']) {
    assert.ok(exported.has(sym), `missing Wasm export ${sym}`)
  }

  // Invalid map id throws on both B and C
  assert.throws(() => engineB.walkable('unknown', { x: 100, y: 100 }), /Unknown map/)
  assert.throws(() => engineC.walkable('unknown', { x: 100, y: 100 }), /Unknown map/)
  assert.throws(() => engineB.route('unknown', { x: 100, y: 100 }, { x: 200, y: 200 }), /Unknown map/)
  assert.throws(() => engineC.route('unknown', { x: 100, y: 100 }, { x: 200, y: 200 }), /Unknown map/)
  assert.throws(() => engineB.slide('unknown', { x: 100, y: 100 }, { x: 1, y: 0 }), /Unknown map/)
  assert.throws(() => engineC.slide('unknown', { x: 100, y: 100 }, { x: 1, y: 0 }), /Unknown map/)

  // Corrupted Wasm rejects cleanly (fallback belongs to upper layer, never inside wasm.ts)
  await assert.rejects(() => createC(new Uint8Array([0, 1, 2, 3])))
})

test('all 6,291,456 integer pixels and fractional edges match across A, B, and C', () => {
  let cells = 0
  let edgeSlides = 0
  const same = (a, b) => a.x === b.x && a.y === b.y
  const edgePoints = [
    { x: 643, y: 524 },
    { x: 642.9999, y: 524 },
    { x: 369, y: 517 },
    { x: 1017, y: 516 },
    { x: 737.9, y: 566.1 },
    { x: 682, y: 266 },
    { x: 1166, y: 365 },
    { x: 1046, y: 516.001 },
    { x: 1472, y: 356 },
  ]
  const edgeDeltas = [
    { x: 1, y: 1 },
    { x: 250, y: 0 },
    { x: 0, y: -60 },
    { x: 100.1, y: -120.3 },
    { x: Infinity, y: 0 },
    { x: 0, y: NaN },
  ]

  for (const map of MAP_IDS) {
    const pixels = Buffer.alloc(1536 * 1024)
    const p = { x: 0, y: 0 }
    for (let y = 0; y < 1024; y++) {
      p.y = y
      for (let x = 0; x < 1536; x++) {
        p.x = x
        const a = engineA.walkable(map, p)
        pixels[y * 1536 + x] = Number(a)
        const b = engineB.walkable(map, p)
        const c = engineC.walkable(map, p)
        if (a !== b || a !== c) {
          assert.fail(`walkable mismatch at ${map} (${x},${y}): A=${a} B=${b} C=${c}`)
        }
        cells++
      }
    }
    assert.equal(createHash('sha256').update(pixels).digest('hex'), originalMap[map], map)
    for (const start of edgePoints) {
      const a = engineA.walkable(map, start)
      assert.equal(engineB.walkable(map, start), a, `B edge walkable ${map} ${JSON.stringify(start)}`)
      assert.equal(engineC.walkable(map, start), a, `C edge walkable ${map} ${JSON.stringify(start)}`)
      cells++
      for (const delta of edgeDeltas) {
        const u = engineA.slide(map, start, delta)
        const vB = engineB.slide(map, start, delta)
        const vC = engineC.slide(map, start, delta)
        assert.ok(same(u, vB), `B edge slide ${map} ${JSON.stringify({ start, delta, u, vB })}`)
        assert.ok(same(u, vC), `C edge slide ${map} ${JSON.stringify({ start, delta, u, vC })}`)
        edgeSlides++
      }
    }
  }
  assert.equal(cells, 4 * 1536 * 1024 + 4 * edgePoints.length)
  auditSummary.cells = cells
  auditSummary.edgeSlides = edgeSlides
})

test('all 769 routes, segments, slides, and buffer isolation match bit-for-bit across A, B, and C', () => {
  const cases = buildCases()
  assert.equal(cases.length, 769)
  const same = (a, b) => a.x === b.x && a.y === b.y

  const expectA = cases.map(({ map, start, goal, r }) => engineA.route(map, start, goal, r))
  const refReplayOffsets = []

  for (const [id, eng] of [
    ['A', engineA],
    ['B', engineB],
    ['C', engineC],
  ]) {
    // Retain every path across all 769 queries to verify no scratch aliasing.
    const observed = id === 'A' ? expectA : cases.map(({ map, start, goal, r }) => eng.route(map, start, goal, r))
    let segments = 0
    let slides = 0
    const replayOffsets = []

    for (let i = 0; i < cases.length; i++) {
      const { map, start, goal, r, group } = cases[i]
      const a = expectA[i]
      const b = observed[i]
      assert.equal(b.length, a.length, `${id} route length mismatch on case ${i}`)
      for (let k = 0; k < a.length; k++) {
        assert.ok(same(a[k], b[k]), `${id} route point mismatch on case ${i}[${k}]`)
      }
      if (group === 'spot' || group === 'story') {
        const end = b.at(-1) ?? start
        assert.ok(Math.hypot(end.x - goal.x, end.y - goal.y) <= r, `${id} failed reach on case ${i}`)
      }
      let feet = start
      for (let k = 0; k < a.length; k++) {
        const p = a[k]
        const delta = { x: p.x - feet.x, y: p.y - feet.y }
        const u = engineA.slide(map, feet, delta)
        const v = eng.slide(map, feet, delta)
        assert.ok(same(u, v), `${id} segment slide mismatch on case ${i}[${k}]`)
        assert.ok(engineA.walkable(map, p) && engineA.walkable(map, v), `${id} unwalkable point on case ${i}[${k}]`)
        if (Math.hypot(p.x - v.x, p.y - v.y) >= 1e-7) {
          replayOffsets.push({ i, k, map, feet, goal, r, p, v })
        }
        feet = p
        segments++
        slides++
      }
      if (Number.isFinite(goal.x)) {
        for (const scale of [1, 0.01, -0.015]) {
          const delta = { x: (goal.x - start.x) * scale, y: (goal.y - start.y) * scale }
          const u = engineA.slide(map, start, delta)
          const v = eng.slide(map, start, delta)
          assert.ok(same(u, v), `${id} scaled slide mismatch on case ${i} scale=${scale}`)
          slides++
        }
      }
    }

    if (id === 'A') {
      refReplayOffsets.push(...replayOffsets)
    } else {
      assert.deepEqual(replayOffsets, refReplayOffsets, `${id} slide replay offsets diverged from A`)
    }
    auditSummary.engines[id] = {
      paths: cases.length,
      segments,
      slides,
      replayOffsets: replayOffsets.length,
    }
  }
})

test('RainRun 3-seed full playthrough is frame-for-frame identical across A, B, and C', async () => {
  // Run the real scene with each implementation in this isolated test process.
  const saved = { ...navigation }
  function play(engine) {
    try {
      Object.assign(navigation, engine)
      return playCourtSeeds(RainRun, engineA)
    } finally {
      Object.assign(navigation, saved)
    }
  }
  const framesA = play(engineA)
  const framesB = play(engineB)
  const framesC = play(engineC)
  assert.deepEqual(framesB, framesA, 'B diverged in RainRun')
  assert.deepEqual(framesC, framesA, 'C diverged in RainRun')
  auditSummary.rainRunFrames = framesA.map(f => f.length)

  if (process.env.NAV_AUDIT_OUT) {
    const outPath = resolve(process.env.NAV_AUDIT_OUT)
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, JSON.stringify(auditSummary, null, 2) + '\n', 'utf8')
  }
})
