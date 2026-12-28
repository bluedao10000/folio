import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync, rmSync } from 'node:fs'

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
          frames: path.resolve(webRoot, 'src/features/worlds/companion/acrobat/actor-frames.ts'),
          reactions: path.resolve(webRoot, 'src/features/worlds/companion/acrobat/character-reactions.ts'),
          themes: path.resolve(webRoot, 'src/features/worlds/companion/acrobat/themes.ts'),
        },
        formats: ['es'],
        fileName: (_format, entry) => `${entry}.mjs`,
      },
    },
  })
  return {
    ...await import(path.join(outDir, 'acrobat.mjs') + `?t=${Date.now()}`),
    ...await import(path.join(outDir, 'frames.mjs') + `?t=${Date.now()}`),
    ...await import(path.join(outDir, 'reactions.mjs') + `?t=${Date.now()}`),
    ...await import(path.join(outDir, 'themes.mjs') + `?t=${Date.now()}`),
  }
}

test('ChatAcrobatEngine full-screen multi-ledge leaping, skidding, rolling, toys & passthrough hitTest', async t => {
  const {
    ChatAcrobatEngine, MAOMAO_APOTHECARY_THEME, JINSHI_IMPERIAL_THEME, getStageTheme, actorClips, actorFrame, characterReactions,
  } = await loadAcrobatEngine()
  const viewport = { width: 360, height: 246, room: true }
  const make = theme => new ChatAcrobatEngine({ viewport, theme, seed: 2026 })
  const run = (engine, steps) => {
    for (let i = 0; i < steps; ++i) engine.step(1 / 60)
  }
  const read = file => JSON.parse(readFileSync(path.resolve(webRoot, file), 'utf8'))
  const pack = 'src/features/worlds/companion/packs/apothecary-diaries-s3-2026'
  const sheet = atlas => ({
    frameCount: atlas.frames.length, frameWidth: atlas.frames[0].frame.w, frameHeight: atlas.frames[0].frame.h,
    image: { naturalWidth: atlas.meta.size.w, naturalHeight: atlas.meta.size.h },
  })

  await t.test('16-frame packs never sample a missing roll on entry, tap, launch or landing', () => {
    const atlas = read(`${pack}/maomao/atlas.json`)
    const pkg = read(`${pack}/maomao/character.json`)
    atlas.frames = atlas.frames.slice(0, 16)
    atlas.meta.frameTags = atlas.meta.frameTags.filter(tag => tag.name !== 'roll')
    atlas.meta.size.h = 512
    delete pkg.actions.roll
    pkg.intentMap.playful_tumble.action = 'walk'
    const clips = actorClips(sheet(atlas), atlas, pkg)
    assert.equal(clips.roll.length, 0)
    const actor = make(MAOMAO_APOTHECARY_THEME)
    actor.setRollAvailable(Boolean(clips.roll.length))
    assert.equal(actorFrame(actor, clips), clips.idle[0])
    const seen = new Set()
    for (let frame = 0; frame < 1800; ++frame) {
      if ([12, 20].includes(frame)) actor.tease(true)
      if (frame === 71) actor.tossSeed()
      if (frame === 160) actor.onChatReplyArrived('warm', 'playful_tumble')
      actor.step(1 / 60)
      const rect = actorFrame(actor, clips)
      assert.ok(atlas.frames.some(entry => entry.frame === rect))
      assert.ok(rect.y + rect.h <= 512)
      seen.add(rect)
    }
    assert.ok(seen.size > 4 && actor.getDebugSnapshot().stats.jumpsCompleted > 0)
    assert.equal(actor.getDebugSnapshot().stats.rollsCompleted, 0)
  })

  await t.test('a neutral stage honors custom stand, stride and bow tags and still-image fallback', () => {
    const atlas = read('test/fixtures/companion-mock-pack/atlas.json')
    const pkg = read('test/fixtures/companion-mock-pack/character.json')
    const clips = actorClips(sheet(atlas), atlas, pkg)
    assert.deepEqual(clips.walk, atlas.frames.slice(2, 6).map(frame => frame.frame))
    assert.equal(clips.roll.length, 0)
    const theme = getStageTheme('another-work/character', '角色')
    const actor = make(theme)
    assert.equal(actor.showToys, false)
    assert.equal(actor.hitTest(actor.seed.x, actor.seed.y), null)
    assert.equal(actor.hitTest(actor.tray.x, actor.tray.y), null)
    actor.onChatReplyArrived('flustered', 'bashful_react')
    run(actor, 32)
    assert.equal(actorFrame(actor, clips), atlas.frames[8].frame)
    assert.equal(actorFrame(actor, actorClips(sheet(atlas), atlas, pkg, ['bow'])), clips.idle[0])
    const fallback = { ...sheet(atlas), fallbackOnly: true, image: { naturalWidth: 96, naturalHeight: 108 } }
    assert.deepEqual(actorFrame(actor, actorClips(fallback, atlas, pkg)), { x: 0, y: 0, w: 96, h: 108 })
    actor.onChatMessageSent()
    run(actor, 12)
    assert.ok(clips.walk.includes(actorFrame(actor, clips)))
    assert.equal(actor.getDebugSnapshot().actor.speech, '')
  })

  await t.test('the first three basic packs pause, approach then withdraw, or sidestep and hold', () => {
    const trio = () => [
      'seitokai-ana-tv-2026/hisako', 'dark-summoner-on-air-2026/roni', 'ranma-half-s3-2026/ranma',
    ].map(key => make(getStageTheme(key, '角色')))
    for (const trigger of ['send', 'doubleTap']) {
      const stages = trio()
      const [hisako, roni, ranma] = stages
      const origin = hisako.actor.x
      for (const stage of stages) {
        if (trigger === 'send') stage.onChatMessageSent()
        else {
          stage.tease(true)
          run(stage, 6)
          stage.tease(true)
        }
        run(stage, 17)
      }
      assert.equal(hisako.actor.x, origin)
      assert.equal(hisako.actor.face, -1)
      assert.ok(roni.actor.x > origin + 10 && roni.actor.vx > 0)
      assert.ok(ranma.actor.x > roni.actor.x && ranma.actor.vx === 0)
      const stop = ranma.actor.x
      run(roni, 30)
      assert.ok(roni.actor.vx < 0)
      run(roni, 32)
      run(ranma, 62)
      assert.equal(roni.actor.x, origin)
      assert.equal(ranma.actor.x, stop)
    }
    for (const stage of trio()) {
      stage.onChatReplyArrived('warm', 'curious_step')
      run(stage, 7)
      const position = stage.actor.x
      assert.ok(position > viewport.width / 2)
      stage.onChatReplyArrived('warm', 'quiet_companion')
      stage.onChatMessageSent()
      stage.tease(true)
      run(stage, 240)
      assert.equal(stage.actor.x, position)
      assert.equal(stage.getDebugSnapshot().actor.speech, '')
      assert.equal(stage.particles.length, 0)
      stage.setConversationQuiet(false)
      stage.setReducedMotion(true)
      stage.onChatMessageSent()
      stage.onChatReplyArrived('warm', 'curious_step')
      run(stage, 120)
      assert.equal(stage.actor.x, position)
    }
  })

  await t.test('personalities are grounded, distinguishable on the same input and cancel on quiet or a new reply', () => {
    const tapPaths = new Set()
    const listenPaths = new Set()
    const labels = new Set()
    for (const [key, profile] of characterReactions) {
      const theme = getStageTheme(key, '同名')
      const foreign = getStageTheme('foreign/' + key.split('/')[1], '同名')
      assert.equal(foreign.reaction, undefined)
      assert.equal(theme.reaction.label, profile.label)
      assert.ok(!labels.has(profile.label), key)
      labels.add(profile.label)
      const readPath = trigger => {
        const engine = make(theme)
        trigger(engine)
        const trace = []
        for (let i = 0; i < 25; ++i) {
          run(engine, 3)
          const { x, y, face, airborne, rolling } = engine.getDebugSnapshot().actor
          assert.equal(airborne || rolling, false, key)
          assert.equal(y, engine.ledges[0].y)
          trace.push([x, face])
        }
        return JSON.stringify(trace)
      }
      const tap = readPath(e => e.tease(false))
      const listen = readPath(e => e.onChatMessageSent())
      assert.ok(!tapPaths.has(tap), key + ' shares a prop response')
      assert.ok(!listenPaths.has(listen), key + ' shares a listening response')
      tapPaths.add(tap)
      listenPaths.add(listen)

      for (const edge of [0, 1]) {
        const engine = make(theme)
        const [lo, hi] = engine.bounds(0)
        engine.actor.x = edge ? hi : lo
        engine.tease(false)
        run(engine, 8)
        engine.onChatMessageSent()
        assert.equal(engine.getDebugSnapshot().actor.speech, '')
        for (let i = 0; i < 80; i++) {
          run(engine, 1)
          assert.ok(engine.actor.x >= lo && engine.actor.x <= hi, key)
        }
        const stopped = engine.actor.x
        engine.onChatReplyArrived('warm', 'idle_rest')
        run(engine, 75)
        assert.equal(engine.actor.x, stopped, key + ' approached on a comforting reply')
        assert.equal(engine.getDebugSnapshot().actor.speech, '')
        engine.onChatReplyArrived('warm', 'curious_step')
        run(engine, 32)
        engine.tease(false)
        run(engine, 6)
        const interrupted = engine.actor.x
        engine.onChatReplyArrived('calm', 'quiet_companion')
        engine.tease(true)
        run(engine, 240)
        assert.equal(engine.actor.x, interrupted)
        assert.equal(engine.getDebugSnapshot().actor.speech, '')
        assert.deepEqual(engine.particles, [])
        engine.setConversationQuiet(false)
        engine.tease(false)
        assert.equal(engine.getDebugSnapshot().actor.speech, profile.lines[0])
      }

      const disabled = make(theme)
      disabled.setWalkAvailable(false)
      disabled.tease(false)
      run(disabled, 90)
      disabled.onChatMessageSent()
      run(disabled, 120)
      disabled.onChatReplyArrived('warm', 'curious_step')
      run(disabled, 180)
      assert.equal(disabled.actor.x, viewport.width / 2, key + ' moved without walk frames')
    }
    assert.equal(labels.size, 18)
  })

  await t.test('missing walk frames prevent sliding during sends and approaches', () => {
    for (const theme of [getStageTheme('unlisted/guest', '访客'), JINSHI_IMPERIAL_THEME]) {
      const actor = make(theme)
      const start = actor.actor.x
      actor.setWalkAvailable(false)
      actor.onChatMessageSent()
      run(actor, 60)
      assert.equal(actor.actor.x, start)
      actor.onChatReplyArrived('warm', 'curious_step')
      run(actor, 120)
      assert.equal(actor.actor.x, start)
    }
  })

  await t.test('the courtier blinks briefly with both the published and bundled idle clips', () => {
    const atlas = read(`${pack}/jinshi/atlas.json`)
    const pkg = read(`${pack}/jinshi/character.json`)
    for (const [index, duration] of [[1, 150], [2, 95]]) {
      pkg.actions.idle.blinkFrameIndex = index
      pkg.actions.idle.frameDurationsMs[index] = duration
      const clips = actorClips(sheet(atlas), atlas, pkg)
      const actor = make(JINSHI_IMPERIAL_THEME)
      let closed = 0
      for (let i = 0; i < 156; i++) {
        if (actorFrame(actor, clips) === clips.idle[index]) closed++
        run(actor, 1)
      }
      assert.ok(Math.abs(closed - duration * 60 / 1000) <= 1, `blink frame ${index} held for ${closed} frames`)
    }
  })

  await t.test('a quick reply interrupts the step and a short blink never holds for a whole idle beat', () => {
    const atlas = read(`${pack}/maomao/atlas.json`)
    const pkg = read(`${pack}/maomao/character.json`)
    pkg.actions.idle.blinkFrameIndex = 1
    const clips = actorClips(sheet(atlas), atlas, pkg)
    const actor = make(getStageTheme('seitokai-ana-tv-2026/arisu', '有栖'))
    actor.onChatMessageSent()
    run(actor, 5)
    const stop = actor.actor.x
    actor.onChatReplyArrived('calm', 'idle_rest')
    let blinkFrames = 0
    for (let frame = 0; frame < 135; frame++) {
      run(actor, 1)
      assert.equal(actor.actor.x, stop)
      if (actorFrame(actor, clips) === clips.idle[1]) blinkFrames++
    }
    assert.ok(blinkFrames >= 8 && blinkFrames <= 17, 'two short blinks in the acknowledgement')
    actor.onChatReplyArrived('flustered', 'bashful_react')
    run(actor, 15)
    assert.ok(clips.shy.includes(actorFrame(actor, clips)))
    actor.setReducedMotion(true)
    actor.tease(false)
    run(actor, 20)
    assert.equal(actorFrame(actor, clips), clips.idle[0])
  })

  await t.test('the same double tap rolls Maomao, but Jinshi takes a step and covers his smile', () => {
    const cat = make(MAOMAO_APOTHECARY_THEME)
    const jin = make(JINSHI_IMPERIAL_THEME)
    const jinAtlas = read(`${pack}/jinshi/atlas.json`)
    const jinClips = actorClips(sheet(jinAtlas), jinAtlas)
    assert.doesNotMatch(jin.actor.text, /药籽|月华珠/)
    assert.equal(jin.seed.flower, true)
    const start = jin.actor.x
    for (const stage of [cat, jin]) {
      stage.tease(true)
      run(stage, 8)
      stage.tease(true)
      run(stage, 14)
    }
    assert.ok(cat.getDebugSnapshot().actor.rolling)
    assert.ok(!jin.getDebugSnapshot().actor.rolling)
    run(jin, 54)
    assert.ok(Math.abs(start - jin.actor.x) > 12)
    assert.ok(jinClips.shy.includes(actorFrame(jin, jinClips)))
    jin.nudgeDoll()
    run(jin, 18)
    assert.ok(Math.abs(jin.toys.dollAngle) > 0.15)
    assert.match(jin.getDebugSnapshot().actor.speech, /玉佩/)
    assert.ok(jin.petals.length)
    assert.equal(jin.pointerDown(jin.seed.x, jin.seed.y - 22)?.kind, 'seed')
    assert.equal(jin.seed.flower, true)
    assert.doesNotMatch(jin.actor.text, /药籽|月华珠/)
    run(jin, 600)
    assert.equal(jin.getDebugSnapshot().stats.rollsCompleted, 0)
  })

  await t.test('a quiet answer during a toss lets the seed land without triggering a celebration', () => {
    const stage = make(MAOMAO_APOTHECARY_THEME)
    stage.tossSeed()
    run(stage, 10)
    assert.equal(stage.seed.floor, -1)
    stage.onChatReplyArrived('silent')
    run(stage, 66)
    assert.equal(stage.seed.floor, 99)
    assert.equal(stage.petals.length, 0)
    assert.equal(stage.flowers, 0)
    assert.equal(stage.getDebugSnapshot().actor.speech, '')
  })

  await t.test('a quiet answer cancels a held tray before pointer release can flip the saved setting', () => {
    const stage = make(MAOMAO_APOTHECARY_THEME)
    const soft = stage.tray.soft
    assert.equal(stage.pointerDown(stage.tray.x, stage.tray.y)?.kind, 'tray')
    stage.onChatReplyArrived('calm', 'quiet_companion')
    stage.pointerUp()
    assert.equal(stage.tray.soft, soft)
    assert.equal(stage.grip, null)
    assert.equal(stage.getDebugSnapshot().actor.speech, '')
  })

  await t.test('a send, a quiet reply, a comforting reply and a curious step are distinct', () => {
    for (const theme of [MAOMAO_APOTHECARY_THEME, JINSHI_IMPERIAL_THEME, getStageTheme('work/person', '人物')]) {
      const stage = make(theme)
      stage.onChatMessageSent()
      run(stage, 14)
      assert.equal(Boolean(stage.actor.jump), theme.kind === 'apothecary')
      stage.onChatReplyArrived('warm', 'quiet_companion')
      run(stage, 60)
      const start = stage.actor.x
      stage.tease(true)
      stage.tease(true)
      run(stage, 360)
      assert.equal(stage.getDebugSnapshot().actor.speech, '')
      assert.equal(stage.actor.x, start)
      stage.setConversationQuiet(false)
      stage.onChatReplyArrived('warm', 'idle_rest')
      run(stage, 50)
      assert.equal(stage.actor.x, start)
      assert.equal(stage.getDebugSnapshot().actor.speech, '')
      stage.onChatReplyArrived('warm', 'curious_step')
      run(stage, 58)
      assert.ok(Math.abs(start - stage.actor.x) > 6)
      assert.equal(stage.getDebugSnapshot().stats.rollsCompleted, 0)
    }
  })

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
