import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rmSync } from 'node:fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(__dirname, '..')
const outDir = path.resolve(webRoot, 'dist/test-chat-acrobat')

async function loadAcrobatEngine() {
  rmSync(outDir, { recursive: true, force: true })
  await build({
    root: webRoot,
    configFile: false,
    logLevel: 'silent',
    build: {
      outDir,
      emptyOutDir: true,
      target: 'node20',
      minify: false,
      lib: {
        entry: path.resolve(webRoot, 'src/features/worlds/companion/acrobat/acrobat-engine.ts'),
        formats: ['es'],
        fileName: () => 'acrobat.mjs',
      },
    },
  })
  return import(path.join(outDir, 'acrobat.mjs') + `?t=${Date.now()}`)
}

test('ChatAcrobatEngine full-screen multi-ledge leaping, skidding, rolling, toys & passthrough hitTest', async t => {
  const { ChatAcrobatEngine } = await loadAcrobatEngine()

  await t.test('performs true multi-ledge vertical leaps across all 4 tiers without page switching', () => {
    const engine = new ChatAcrobatEngine({
      viewport: { width: 1280, height: 860, composerTopY: 740, headerTopY: 96 },
      seed: 2026,
    })
    assert.equal(engine.ledges.length, 4)

    // Call to top perch (ledge 3), then right shelf (ledge 2), then ground (ledge 0)
    const top = engine.ledges[3]
    engine.callToPoint((top.a + top.b) * 0.5, 3)
    let sawAirborne = false
    for (let i = 0; i < 160; i++) {
      engine.step(0.025)
      if (engine.getDebugSnapshot().actor.airborne) sawAirborne = true
    }
    assert.equal(sawAirborne, true, 'Must enter real parabolic airborne jump')

    const right = engine.ledges[2]
    engine.callToPoint((right.a + right.b) * 0.5, 2)
    for (let i = 0; i < 160; i++) engine.step(0.025)

    const ground = engine.ledges[0]
    engine.callToPoint(ground.a + 260, 0)
    for (let i = 0; i < 160; i++) engine.step(0.025)

    const dbg = engine.getDebugSnapshot()
    assert.ok(dbg.stats.jumpsCompleted >= 3, `Expected >= 3 completed jumps, got ${dbg.stats.jumpsCompleted}`)
    assert.ok(dbg.stats.maxVerticalSpanPx >= 450, `Expected full-screen vertical span >= 450px, got ${dbg.stats.maxVerticalSpanPx}`)
    assert.ok(dbg.stats.visitedLedges.includes(0) && dbg.stats.visitedLedges.includes(2) && dbg.stats.visitedLedges.includes(3))
  })

  await t.test('double-tap triggers weighted tumble roll; golden seed + soft/hard tray + mini-toys respond cleanly', () => {
    const engine = new ChatAcrobatEngine({
      viewport: { width: 1280, height: 860, composerTopY: 740, headerTopY: 96 },
      seed: 77,
    })
    // Empty chat middle passes straight through (hitTest === null)
    assert.equal(engine.hitTest(640, 480), null)

    // Double-tap Maomao triggers roll
    engine.tease(true)
    engine.step(0.1)
    engine.tease(true)
    for (let i = 0; i < 50; i++) engine.step(0.025)
    assert.ok(engine.getDebugSnapshot().stats.rollsCompleted >= 1)

    // Lamp toggle extinguishes left corner curtain shadow; relighting restores it
    assert.equal(engine.getDebugSnapshot().toys.hasCurtainShadow, true)
    engine.toggleLamp()
    assert.equal(engine.getDebugSnapshot().toys.hasCurtainShadow, false)
    engine.toggleLamp()
    assert.equal(engine.getDebugSnapshot().toys.hasCurtainShadow, true)

    // Windmill spin blows hanging doll & launches paper swallow
    engine.spinWindmill(-1)
    for (let i = 0; i < 30; i++) engine.step(0.025)
    assert.ok(Math.abs(engine.getDebugSnapshot().toys.millSpeed) > 1)
    assert.ok(Math.abs(engine.getDebugSnapshot().toys.dollAngle) > 0.1)

    // Flip tray soft -> hard -> soft & toss seed
    assert.equal(engine.tray.soft, true)
    engine.flipTray()
    assert.equal(engine.tray.soft, false)
    engine.tossSeed()
    assert.equal(engine.seed.floor, -1)
  })
})
