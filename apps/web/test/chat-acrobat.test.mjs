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

  await t.test('supports Jinshi imperial theme with character-authentic lines & multi-ledge jumps', () => {
    const engine = new ChatAcrobatEngine({
      viewport: { width: 1280, height: 860, composerTopY: 740, headerTopY: 96 },
      seed: 99,
      theme: {
        id: 'imperial-jinshi',
        assetKey: 'apothecary-diaries-s3-2026/jinshi',
        workSlug: 'apothecary-diaries-s3-2026',
        characterSlug: 'jinshi',
        displayName: '壬氏',
        toysLabel: '宫廷雅物',
        productionReady: true,
        loadPropAtlasSource: async () => ({ url: '', frames: {} }),
        palette: {
          bubbleBgTop: '#f8f4fc', bubbleBgBottom: '#ebe2f5', bubbleBorder: '#322844',
          bubbleInnerBorder: 'rgba(176,152,206,0.58)', bubbleText: '#2c223c',
          rippleStroke: '#c9b4ec', sealSoftBg: 'rgba(66,56,108,0.92)',
          sealHardBg: 'rgba(156,106,36,0.92)', sealBorder: '#e2cc92',
          petalFill: '#d9c2f0', petalStroke: '#5b467a',
        },
        locomotion: { maxSpeedDesktop: 445, maxSpeedMobile: 335, jumpGravity: 2020, hideWeight: 0.14, rollWeight: 0.12 },
        lines: {
          debut: '失礼了…这枚月华珠倒是颇有趣味。', tossSeed: '接稳了。', tossAgain: '再来一次也无妨。',
          trayFlipBounce: '呵，弹得倒挺高。', trayHardBounce: '嗯？换了金鼓面么。', traySoftLand: '稳稳落下了…',
          bloom: '紫牡丹开了，倒配此景。', sneeze: '咳…花香太浓了。', called: '这就过去。', caught: '抓到你了。',
          teaseGrounded: '别乱动本官的衣袖。', teaseBusy: '且慢，先让我落脚！', doubleTapRoll: '仅此一次，不可外传！',
          foundHiding: '咳…你何时看穿的？', perchHigh: '登高望远，心境清朗不少。',
          lampOn: '宫灯一亮，玉佩的影子也清晰了。', lampOff: '灯影暗下，倒添几分静谧。',
          windmillSpin: '清风徐来，折鹤飞过去啦！', dollNudge: '玉佩晃得可真欢。',
          chatSent: ['且听你细说。'], chatReply: ['话已至此，可还满意？'], chatReplyBashful: '别、别突然这么说啊……',
        },
      },
    })
    assert.ok(engine.actor.text.includes('月华珠'))
    engine.toggleLamp()
    assert.ok(engine.actor.text.includes('灯影暗下'))
    engine.toggleLamp()
    assert.ok(engine.actor.text.includes('玉佩的影子'))
    engine.callToPoint(640, 3)
    for (let i = 0; i < 160; i++) engine.step(0.025)
    assert.ok(engine.getDebugSnapshot().stats.visitedLedges.includes(3))
  })
})
