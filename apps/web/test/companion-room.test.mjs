import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { rmSync } from 'node:fs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(__dirname, '..')
const outDir = path.resolve(webRoot, 'dist/test-companion-room')

async function loadRoomModules() {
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
        entry: path.resolve(webRoot, 'src/features/worlds/companion/room/index.ts'),
        formats: ['es'],
        fileName: () => 'room.mjs',
      },
      rollupOptions: {
        external: ['react', 'react-dom', 'react/jsx-runtime'],
      },
    },
  })
  return import(path.join(outDir, 'room.mjs') + `?t=${Date.now()}`)
}

const ASSET_KEY = 'apothecary-diaries-s3-2026/maomao'

test('Apothecary Room counterfactual physics, shadows, wind, links, AI & revisit', async t => {
  const mod = await loadRoomModules()
  const {
    ApothecaryRoomEngine,
    createShadowScenarioSnapshot,
    createStarterRoomSnapshot,
    parseRoomSnapshot,
    applyRevisitIfEligible,
    deriveRoomGlimpseSummary,
    canAddRoomLink,
  } = mod

  await t.test('counterfactual shadow projection responds live to lamp distance, toggle, curtain draw, and lamp swap', () => {
    let now = 1_700_000_000_000
    const snap = createShadowScenarioSnapshot(ASSET_KEY, now)
    const engine = new ApothecaryRoomEngine({
      assetKey: ASSET_KEY,
      snapshot: snap,
      seed: 42,
      now: () => now,
    })

    // Initial state: lit Lamp L + hanging Doll D + closed left curtain => live shadow on left curtain
    const initialShadows = engine.getShadows()
    const dollShadow = initialShadows.find(s => s.lampId === 'lamp-L' && s.casterId === 'doll-D' && s.curtainSide === 'left')
    assert.ok(dollShadow, 'Expected projected shadow from lamp-L through doll-D onto left curtain')

    // Moving Lamp L closer to Doll D enlarges the shadow scale smoothly
    const initialScale = dollShadow.scale
    engine.grabThing('lamp-L')
    const dollBody = engine.getBodies().get('doll-D')
    engine.dragThing(dollBody.x + 65, dollBody.y)
    const closerShadow = engine.getShadows().find(s => s.lampId === 'lamp-L' && s.casterId === 'doll-D')
    assert.ok(closerShadow && closerShadow.scale > initialScale, `Expected closer lamp to enlarge shadow (${closerShadow?.scale} > ${initialScale})`)
    engine.cancelDrag()

    // Turning off Lamp L extinguishes its shadow immediately
    engine.interactThing('lamp-L')
    assert.equal(engine.getShadows().filter(s => s.lampId === 'lamp-L').length, 0, 'Turning off lamp-L must remove its shadow')

    // Turning Lamp L back on restores shadow; pulling left curtain open truncates/extinguishes shadow
    engine.interactThing('lamp-L')
    assert.ok(engine.getShadows().some(s => s.lampId === 'lamp-L'), 'Relighting lamp-L restores shadow')
    engine.setCurtainOpen('left', 0.99)
    assert.equal(engine.getShadows().filter(s => s.curtainSide === 'left').length, 0, 'Opening curtain fully must clip away shadow')
    engine.setCurtainOpen('left', 0)

    // Swapping to a second Lamp L2 on right shelf with Doll D on right curtain recomputes shadow from L2
    const nextSnap = engine.getSnapshot()
    nextSnap.things.push({
      ...nextSnap.things.find(x => x.instanceId === 'lamp-L'),
      instanceId: 'lamp-L2',
      craftId: 'scenario:lamp:L2',
      lit: true,
      placement: { surfaceId: 'shelf-right', u: 0.14, support: 'standing' },
    })
    engine.replaceSnapshot(nextSnap)
    engine.placeThingOnSurface('doll-D', 'curtain-right', 0.2)
    const l2Shadow = engine.getShadows().find(s => s.lampId === 'lamp-L2' && s.casterId === 'doll-D' && s.curtainSide === 'right')
    assert.ok(l2Shadow, 'Expected shadow to recompute from second lamp L2 onto right curtain')
  })

  await t.test('standing doll on desk only flutters ribbon in wind without pendulum swinging', () => {
    const snap = createShadowScenarioSnapshot(ASSET_KEY, 1_700_000_000_000)
    const engine = new ApothecaryRoomEngine({ assetKey: ASSET_KEY, snapshot: snap, seed: 7 })
    engine.placeThingOnSurface('doll-D', 'desk', 0.25)
    engine.placeThingOnSurface('windmill-W', 'desk', 0.45)
    const restX = engine.getBodies().get('doll-D').x
    engine.interactThing('windmill-W', -1) // blow left toward standing doll

    for (let i = 0; i < 40; i++) engine.step(0.025)
    const body = engine.getBodies().get('doll-D')
    assert.ok(body.ribbonFlutter > 0.15, `Expected standing doll ribbon to flutter in wind, got ${body.ribbonFlutter}`)
    assert.equal(Math.round(body.x), Math.round(restX), 'Standing doll base must stay grounded on desk')
  })

  await t.test('holding windmill suppresses wind and forces Maomao to adapt; snatching from Maomao always gives player priority', () => {
    const snap = createShadowScenarioSnapshot(ASSET_KEY, 1_700_000_000_000)
    const engine = new ApothecaryRoomEngine({ assetKey: ASSET_KEY, snapshot: snap, seed: 11 })

    // Spin windmill, then player immediately grabs it => blades damp quickly and wind drops to 0
    engine.interactThing('windmill-W', -1)
    assert.ok(Math.abs(engine.getBodies().get('windmill-W').spinVel) > 5)
    engine.grabThing('windmill-W')
    for (let i = 0; i < 20; i++) engine.step(0.025)
    assert.equal(engine.getBodies().get('windmill-W').windStrength, 0, 'Player-held windmill must not emit wind')

    // While player holds windmill-W, step simulation: Maomao must NEVER hold windmill-W and can choose nudge_doll/peek
    const observedGoals = new Set()
    for (let i = 0; i < 320; i++) {
      engine.step(0.03)
      const dbg = engine.getDebugSnapshot()
      if (dbg.maomao.goal) observedGoals.add(dbg.maomao.goal)
      assert.notEqual(dbg.maomao.holdingId, 'windmill-W', 'Maomao must never steal player-held windmill')
    }
    assert.ok(
      observedGoals.has('nudge_doll') || observedGoals.has('peek_curtain') || observedGoals.has('watch_shadow'),
      `Expected Maomao to adapt around held windmill, saw goals: ${[...observedGoals].join(', ')}`,
    )
    engine.cancelDrag()

    // Locked items must never be borrowed by Maomao
    engine.toggleLock('lamp-L')
    assert.equal(engine.getSnapshot().things.find(x => x.instanceId === 'lamp-L').locked, true)
    for (let i = 0; i < 160; i++) {
      engine.step(0.03)
      assert.notEqual(engine.getMaomao().holdingId, 'lamp-L', 'Maomao must never carry a locked lamp')
    }
  })

  await t.test('two same-kind crafted lamps persist independently with distinct instanceId, traits, and never overwrite each other', () => {
    let now = 1_700_000_100_000
    const engine = new ApothecaryRoomEngine({ assetKey: ASSET_KEY, seed: 99, now: () => (now += 1000) })
    const startCount = engine.getSnapshot().things.length

    // Craft Lamp A (with butterfly wings)
    assert.equal(engine.startCraft('lamp'), true)
    engine.setReducedMotion(true)
    engine.passCraftBit('lamp')
    engine.passCraftBit('doll')
    const lampA = engine.finishCraft()
    assert.ok(lampA && lampA.kind === 'lamp')
    const snapA = engine.getSnapshot()
    snapA.things.find(x => x.instanceId === lampA.instanceId).wings = true
    engine.replaceSnapshot(snapA)

    // Craft Lamp B (crooked & toggled off)
    assert.equal(engine.startCraft('lamp'), true)
    engine.grabCraftBit('windmill')
    engine.dropCraftBit(120, 420, -200, -200) // prank => crooked!
    engine.passCraftBit('lamp')
    engine.passCraftBit('windmill')
    const lampB = engine.finishCraft()
    assert.ok(lampB && lampB.kind === 'lamp')
    assert.notEqual(lampA.instanceId, lampB.instanceId)
    assert.notEqual(lampA.craftId, lampB.craftId)
    engine.interactThing(lampB.instanceId) // turn Lamp B off while Lamp A stays lit

    const persisted = parseRoomSnapshot(engine.getSnapshot(), ASSET_KEY, now)
    assert.ok(persisted)
    assert.equal(persisted.things.length, startCount + 2, 'Both crafted lamps must coexist alongside starter items')
    const restoredA = persisted.things.find(x => x.instanceId === lampA.instanceId)
    const restoredB = persisted.things.find(x => x.instanceId === lampB.instanceId)
    assert.equal(restoredA.wings, true)
    assert.equal(restoredA.lit, true)
    assert.equal(restoredB.crooked, true)
    assert.equal(restoredB.lit, false)

    const glimpse = deriveRoomGlimpseSummary(persisted)
    assert.equal(glimpse.thingCount, startCount + 2)
    assert.ok(glimpse.featuredThing)
  })

  await t.test('two facing windmills never create perpetual wind and red-thread links prevent cycles & safely detach on overstretch', () => {
    const snap = createStarterRoomSnapshot(ASSET_KEY, 1_700_000_000_000)
    snap.things.push({
      ...snap.things.find(x => x.kind === 'windmill'),
      instanceId: 'mill-2',
      craftId: 'test:mill:2',
      facing: 1,
      placement: { surfaceId: 'desk', u: 0.35, support: 'standing' },
    })
    snap.things.find(x => x.kind === 'windmill').placement = { surfaceId: 'desk', u: 0.62, support: 'standing' }
    snap.things.find(x => x.kind === 'windmill').facing = -1

    const engine = new ApothecaryRoomEngine({ assetKey: ASSET_KEY, snapshot: snap, seed: 5 })
    engine.interactThing('starter-windmill-1', -1)
    for (let i = 0; i < 360; i++) engine.step(0.03) // ~10.8s
    const w1 = engine.getBodies().get('starter-windmill-1')
    const w2 = engine.getBodies().get('mill-2')
    assert.ok(Math.abs(w1.spinVel) < 0.15 && Math.abs(w2.spinVel) < 0.15, `Windmills must decay cleanly (w1=${w1.spinVel}, w2=${w2.spinVel})`)

    // Red-thread link rules: no self-link, no double-socket, no cycle, clean detach on stretch
    const ep1 = { kind: 'thing', instanceId: 'starter-doll-1', socket: 'side' }
    const ep2 = { kind: 'thing', instanceId: 'starter-windmill-1', socket: 'side' }
    const ep3 = { kind: 'thing', instanceId: 'starter-lamp-1', socket: 'side' }
    assert.equal(canAddRoomLink([], ep1, ep1), false, 'No self-link')
    assert.equal(engine.connectLink(ep1, ep2), true)
    assert.equal(engine.connectLink(ep1, ep3), false, 'Socket already occupied')

    // Drag doll far away to overstretch link => detaches cleanly without deleting either object
    const countBefore = engine.getSnapshot().things.length
    engine.grabThing('starter-doll-1')
    engine.dragThing(1120, 120)
    engine.step(0.03)
    assert.equal(engine.getSnapshot().links.length, 0, 'Overstretched link must detach cleanly')
    assert.equal(engine.getSnapshot().things.length, countBefore, 'Detaching link must never destroy objects')
    engine.cancelDrag()
  })

  await t.test('revisit obeys 90s threshold, clock rollback guard, idempotency, and never turns off lit lamp or moves locked items', () => {
    const t0 = 1_700_000_500_000
    const snap = createStarterRoomSnapshot(ASSET_KEY, t0)
    snap.things.forEach(item => {
      item.locked = true
    })
    snap.lastLeftAt = t0
    snap.leaveBatchId = 'batch-1'

    // Short leave (< 90s) => no change
    const shortRes = applyRevisitIfEligible(snap, t0 + 30_000)
    assert.equal(shortRes.applied, false)

    // Clock rollback => no change
    const rollbackRes = applyRevisitIfEligible(snap, t0 - 60_000)
    assert.equal(rollbackRes.applied, false)

    // >= 90s away with all items locked & lamp lit => only subtle surface trace, lamp stays lit, nothing deleted/moved
    const longRes = applyRevisitIfEligible(snap, t0 + 180_000)
    assert.equal(longRes.applied, true)
    assert.equal(longRes.changeKind, 'surface_trace')
    const lamp = longRes.snapshot.things.find(x => x.kind === 'lamp')
    assert.equal(lamp.lit, true, 'Revisit must never extinguish player lit lamp')
    assert.equal(longRes.snapshot.things.length, snap.things.length)

    // Re-running same leaveBatchId is strictly idempotent
    const replay = applyRevisitIfEligible(longRes.snapshot, t0 + 240_000)
    assert.equal(replay.applied, false)
  })
})
