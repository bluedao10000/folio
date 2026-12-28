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
        entry: {
          acrobat: path.resolve(webRoot, 'src/features/worlds/companion/acrobat/acrobat-engine.ts'),
          themes: path.resolve(webRoot, 'src/features/worlds/companion/acrobat/themes.ts'),
        },
        formats: ['es'],
        fileName: (_format, entry) => `${entry}.mjs`,
      },
    },
  })
  return {
    ...await import(path.join(outDir, 'acrobat.mjs') + `?t=${Date.now()}`),
    ...await import(path.join(outDir, 'themes.mjs') + `?t=${Date.now()}`),
  }
}

test('ChatAcrobatEngine full-screen multi-ledge leaping, skidding, rolling, toys & passthrough hitTest', async t => {
  const { ChatAcrobatEngine, MAOMAO_APOTHECARY_THEME, JINSHI_IMPERIAL_THEME } = await loadAcrobatEngine()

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

  await t.test('Maomao’s stage lines are brief, and the idle actor and seed always land on a real surface', () => {
    for (const line of Object.values(MAOMAO_APOTHECARY_THEME.lines).flat()) {
      assert.ok(line.length > 0 && Array.from(line).length <= 12, line)
    }
    const engine = new ChatAcrobatEngine({ viewport: { width: 360, height: 246, room: true }, seed: 2026 })
    for (let i = 0; i < 30 * 60; i++) {
      engine.step(1 / 60)
      for (const floor of [engine.actor.base, engine.seed.floor]) {
        if (floor > 0 && floor !== 99) assert.ok(engine.ledges[floor].visibleShelf, 'cannot stand in front of the moon')
      }
    }
  })

  await t.test('character room keeps a tappable actor, tosses onto the soft tray and blooms before the opening ends', () => {
    for (const [width, height] of [[288, 196], [360, 246], [720, 258]]) {
      const engine = new ChatAcrobatEngine({ viewport: { width, height, room: true }, seed: 2026 })
      const advance = seconds => {
        for (let i = 0; i < seconds * 60; ++i) {
          engine.step(1 / 60)
          assert.ok(engine.actor.x > 0 && engine.actor.x < width && engine.actor.y < height)
          assert.ok(Array.from(engine.actor.text).length <= 12)
        }
      }
      advance(0.25)
      const { x, y } = engine.actor
      assert.equal(engine.pointerDown(x, y - 32)?.kind, 'cat')
      advance(0.13)
      assert.equal(engine.pointerDown(x, y - 32)?.kind, 'cat')
      assert.ok(engine.getDebugSnapshot().actor.rolling)
      advance(0.8)
      assert.ok(!engine.getDebugSnapshot().actor.rolling)
      engine.tossSeed()
      advance(0.25)
      assert.ok(engine.actor.jump && engine.seed.floor === -1)
      advance(1.05)
      assert.ok(engine.seed.flower && engine.petals.length)
      assert.equal(engine.flowers, 1)
      assert.equal(engine.seed.floor, 99)
      assert.equal(engine.actor.base, 0)
      assert.ok(engine.actor.text.includes('花'))
      engine.flipTray()
      advance(1.5)
      assert.equal(engine.tray.soft, false)
      assert.equal(engine.seed.flower, false)
    }
  })

  await t.test('typing yields to a shelf and a warm reply during takeoff waits for a real landing before rolling', () => {
    const engine = new ChatAcrobatEngine({ viewport: { width: 360, height: 246, room: true }, seed: 9 })
    engine.tossSeed()
    const advance = seconds => {
      for (let i = 0; i < seconds * 60; ++i) engine.step(1 / 60)
    }
    advance(1.4)
    engine.setQuietTyping(true)
    advance(2.4)
    assert.ok([1, 2].includes(engine.actor.base))
    engine.setQuietTyping(false)
    engine.onChatMessageSent()
    advance(0.24)
    assert.ok(engine.actor.jump)
    engine.onChatReplyArrived('warm')
    advance(0.5)
    assert.equal(engine.actor.base, 0)
    assert.ok(engine.getDebugSnapshot().actor.rolling)
    assert.ok(engine.getDebugSnapshot().actor.speech)
    advance(1.0)
    engine.onChatReplyArrived('guarded')
    assert.equal(engine.getDebugSnapshot().actor.speech, MAOMAO_APOTHECARY_THEME.lines.chatReplyDry)
    advance(0.55)
    engine.onChatReplyArrived('flustered')
    assert.ok(engine.getDebugSnapshot().actor.speech.includes('眼神'))
    assert.ok(!engine.getDebugSnapshot().actor.rolling)
    engine.setReducedMotion(true)
    const before = engine.getDebugSnapshot().stats
    engine.onChatMessageSent()
    engine.onChatReplyArrived('warm')
    advance(0.25)
    assert.deepEqual(engine.getDebugSnapshot().stats, before)
  })

  await t.test('supports Jinshi imperial theme with character-authentic lines & multi-ledge jumps', () => {
    const engine = new ChatAcrobatEngine({
      viewport: { width: 1280, height: 860, composerTopY: 740, headerTopY: 96 },
      seed: 99,
      theme: JINSHI_IMPERIAL_THEME,
    })
    assert.ok(engine.actor.text.includes('月华珠'))
    engine.toggleLamp()
    assert.ok(engine.actor.text.includes('灯影暗下'))
    engine.toggleLamp()
    assert.ok(engine.actor.text.includes('玉佩的影子'))
    engine.callToPoint(640, 3)
    for (let i = 0; i < 160; i++) engine.step(0.025)
    assert.ok(engine.getDebugSnapshot().stats.visitedLedges.includes(3))
    engine.onChatReplyArrived('warm')
    assert.equal(engine.actor.text, JINSHI_IMPERIAL_THEME.lines.chatReplyWarm)
    assert.notEqual(engine.actor.text, MAOMAO_APOTHECARY_THEME.lines.chatReplyWarm)
  })
})
