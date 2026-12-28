import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const webRoot = fileURLToPath(new URL('..', import.meta.url))
const vite = await createServer({
  root: webRoot,
  configFile: false,
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
test.after(() => vite.close())

const { sha256Hex, castAliasForName, buildCastIdMap } = await vite.ssrLoadModule('/src/features/worlds/roleplay-cast.ts')
const { resolveCompanionIdentity } = await vite.ssrLoadModule('/src/features/worlds/companion/identity.ts')
const { isCompanionAllowed, isManifestDrivenAllowlist } = await vite.ssrLoadModule('/src/features/worlds/companion/config.ts')
const { resolveApprovedCompanionUrl, parseCompanionManifest } = await vite.ssrLoadModule('/src/features/worlds/companion/manifest.ts')
const { listRegisteredProductionPackKeys, validateCompanionPackConfig } = await vite.ssrLoadModule('/src/features/worlds/companion/registry.ts')
const {
  computeFrameCssSize,
  createInitialCompanionState,
  dispatchCompanionIntent,
  stepCompanionState,
} = await vite.ssrLoadModule('/src/features/worlds/companion/scheduler.ts')
const { matchCompanionTurn, decideCompanionIntent, shouldStayQuiet } = await vite.ssrLoadModule('/src/features/worlds/companion/turn-adapter.ts')
const { CompanionConversationTracker } = await vite.ssrLoadModule('/src/features/worlds/companion/controller.ts')
const { ExplorationSignalAdapter } = await vite.ssrLoadModule('/src/features/worlds/companion/exploration-signals.ts')
const {
  buildPlaygroundLayout,
  parabolicArcExtrema,
  validateTrajectorySegment,
  rectsIntersect,
} = await vite.ssrLoadModule('/src/features/worlds/companion/playground-layout.ts')
const {
  sampleStrideLocomotion,
  sampleParabolicJump,
  sampleSeedBounceTrajectory,
  sampleLeafSCurve,
} = await vite.ssrLoadModule('/src/features/worlds/companion/playground-motion.ts')
const { PlaygroundDirector } = await vite.ssrLoadModule('/src/features/worlds/companion/playground-director.ts')
const { computeEffectsSignature, computeEffectsBackingSize } = await vite.ssrLoadModule('/src/features/worlds/companion/playground-effects.ts')

const p1MaomaoPkg = JSON.parse(
  readFileSync(new URL('./fixtures/companion-p1-maomao-pack/character.json', import.meta.url), 'utf8'),
)
const p1MaomaoAtlas = JSON.parse(
  readFileSync(new URL('./fixtures/companion-p1-maomao-pack/atlas.json', import.meta.url), 'utf8'),
)

const maomaoPkg = JSON.parse(
  readFileSync(new URL('../src/features/worlds/companion/packs/apothecary-diaries-s3-2026/maomao/character.json', import.meta.url), 'utf8'),
)
const maomaoAtlas = JSON.parse(
  readFileSync(new URL('../src/features/worlds/companion/packs/apothecary-diaries-s3-2026/maomao/atlas.json', import.meta.url), 'utf8'),
)
const mockPkg = JSON.parse(
  readFileSync(new URL('./fixtures/companion-mock-pack/character.json', import.meta.url), 'utf8'),
)
const mockAtlas = JSON.parse(
  readFileSync(new URL('./fixtures/companion-mock-pack/atlas.json', import.meta.url), 'utf8'),
)

const apothecaryCast = [
  { slug: 'maomao', name: '猫猫' },
  { slug: 'jinshi', name: '壬氏' },
  { slug: 'chou-u', name: '赵迂' },
]

test('given-name credits resolve only for the exact work and a unique cast member', () => {
  const workSlug = 'ranma-half-s3-2026'
  const sceneCharacter = castAliasForName('良牙')
  const cast = [{ slug: 'ryoga', name: '响良牙' }]
  assert.equal(resolveCompanionIdentity({ workSlug, sceneCharacter, cast })?.canonicalSlug, 'ryoga')
  assert.equal(resolveCompanionIdentity({ workSlug: 'other', sceneCharacter, cast }), null)
  assert.equal(buildCastIdMap([...cast, { slug: 'other', name: '良牙' }], workSlug).get(sceneCharacter), 'other')
  assert.equal(buildCastIdMap([...cast, ...cast], workSlug).has(sceneCharacter), false)
})

test('shared SHA-256 cast alias matches Node crypto and resolves cross-episode Maomao cleanly', () => {
  for (const name of ['猫猫', '壬氏', '赵迂', '小雪', '']) {
    const expected = createHash('sha256').update(name, 'utf8').digest('hex')
    assert.equal(sha256Hex(name), expected)
  }
  const maomaoAlias = castAliasForName('猫猫')
  assert.equal(maomaoAlias, 'cast-941326814856')

  // Episode 11 canonical slug and Episode 12 Ops cast-* alias resolve to the same assetKey
  const ep11 = resolveCompanionIdentity({
    workSlug: 'apothecary-diaries-s3-2026',
    sceneCharacter: 'maomao',
    cast: apothecaryCast,
  })
  const ep12 = resolveCompanionIdentity({
    workSlug: 'apothecary-diaries-s3-2026',
    sceneCharacter: maomaoAlias,
    cast: apothecaryCast,
  })
  assert.equal(ep11?.assetKey, 'apothecary-diaries-s3-2026/maomao')
  assert.equal(ep12?.assetKey, 'apothecary-diaries-s3-2026/maomao')
  assert.equal(ep12?.rawSceneCharacter, maomaoAlias)

  // Same slug in another work MUST NOT share assetKey
  const otherWork = resolveCompanionIdentity({
    workSlug: 'different-anime-2026',
    sceneCharacter: 'maomao',
    cast: [{ slug: 'maomao', name: '猫猫' }],
  })
  assert.equal(otherWork?.assetKey, 'different-anime-2026/maomao')
  assert.notEqual(otherWork?.assetKey, ep11?.assetKey)

  // Ambiguous duplicate names or missing cast return null
  const dupCast = [
    { slug: 'maomao-a', name: '猫猫' },
    { slug: 'maomao-b', name: '猫猫' },
  ]
  assert.equal(buildCastIdMap(dupCast).has(maomaoAlias), false)
  assert.equal(resolveCompanionIdentity({ workSlug: 'apothecary-diaries-s3-2026', sceneCharacter: maomaoAlias, cast: dupCast }), null)
  assert.equal(resolveCompanionIdentity({ workSlug: 'apothecary-diaries-s3-2026', sceneCharacter: 'maomao', cast: [] }), null)
  assert.equal(resolveCompanionIdentity({ workSlug: 'apothecary-diaries-s3-2026', sceneCharacter: undefined, cast: apothecaryCast }), null)
})

test('production registry only registers real production packs and allowlist defaults stay safe', () => {
  const keys = listRegisteredProductionPackKeys()
  assert.deepEqual(keys, ['apothecary-diaries-s3-2026/maomao', 'apothecary-diaries-s3-2026/jinshi'])
  assert.equal(keys.includes('apothecary-diaries-s3-2026/gaoshun'), false)
  assert.equal(keys.some(k => k.includes('mock') || k.includes('kusuriya-demo')), false)

  // Feature off -> always blocked
  assert.equal(isCompanionAllowed('apothecary-diaries-s3-2026/maomao', { enabled: false, allowlist: ['*'], source: 'default-off' }), false)
  assert.equal(isCompanionAllowed('apothecary-diaries-s3-2026/maomao', { enabled: true, allowlist: ['apothecary-diaries-s3-2026/maomao'], source: 'build' }), true)
  assert.equal(isCompanionAllowed('other-work/maomao', { enabled: true, allowlist: ['apothecary-diaries-s3-2026/maomao'], source: 'build' }), false)
  assert.equal(isCompanionAllowed('apothecary-diaries-s3-2026/jinshi', { enabled: true, allowlist: ['apothecary-diaries-s3-2026/*'], source: 'build' }), true)

  // Runtime config validator accepts valid packs and rejects mismatched identity
  validateCompanionPackConfig(maomaoPkg, maomaoAtlas, 'apothecary-diaries-s3-2026/maomao')
  validateCompanionPackConfig(mockPkg, mockAtlas, 'apothecary-diaries-s3-2026/jinshi')
  assert.throws(() => validateCompanionPackConfig(maomaoPkg, maomaoAtlas, 'wrong-work/maomao'))
})

test('reject an incomplete reaction config before the first delivered chat reply can crash the room', () => {
  for (const key of ['intentMap', 'moodMap', 'fallback']) {
    for (const value of [undefined, null, []]) {
      const invalid = { ...maomaoPkg, [key]: value }
      assert.throws(() => validateCompanionPackConfig(invalid, maomaoAtlas, 'apothecary-diaries-s3-2026/maomao'), /reaction config/)
    }
  }
})

test('generalized scheduler runs Maomao 24f and non-Maomao 10f packs without hardcoded action names', () => {
  const bounds = { minX: 8, maxX: 280, bodyWidthPx: 52 }

  // 1. Standing height scaling uses pack display.standingHeightPx (224 vs 96)
  assert.equal(computeFrameCssSize(maomaoPkg.display, 84).heightPx, 96)
  assert.equal(computeFrameCssSize(mockPkg.display, 84).heightPx, 112)

  // 2. Non-Maomao pack: entrance uses `stride`, idle uses `stand` (2 frames, no blink), bashful uses `bow` with holdLastMs
  let s = createInitialCompanionState({
    conversationId: 'c1',
    characterKey: 'apothecary-diaries-s3-2026/jinshi',
    pkg: mockPkg,
    atlas: mockAtlas,
    bounds,
  })
  assert.equal(s.phase, 'entrance')
  assert.equal(s.action, 'stride')
  assert.equal(s.facing, 'left')

  // Walk to center -> settles to `stand`
  for (let i = 0; i < 60 && s.phase === 'entrance'; i++) {
    s = stepCompanionState({ state: s, dtMs: 50, pkg: mockPkg, atlas: mockAtlas, bounds })
  }
  assert.equal(s.phase, 'idle')
  assert.equal(s.action, 'stand')

  // Idle without blink loops 0 -> 1 -> 0 cleanly
  assert.equal(s.frameIndex, 0)
  for (let i = 0; i < 10; i++) s = stepCompanionState({ state: s, dtMs: 90, pkg: mockPkg, atlas: mockAtlas, bounds })
  assert.equal(s.frameIndex, 1)
  for (let i = 0; i < 10; i++) s = stepCompanionState({ state: s, dtMs: 90, pkg: mockPkg, atlas: mockAtlas, bounds })
  assert.equal(s.frameIndex, 0)

  // Same intent `bashful_react` plays `bow` on mock pack (and `shy` on Maomao)
  const seen = new Set()
  s = dispatchCompanionIntent({
    state: s,
    pkg: mockPkg,
    atlas: mockAtlas,
    bounds,
    intent: 'bashful_react',
    eventKey: 'evt-1',
    seenEventKeys: seen,
    triggerReason: 'flustered',
  })
  assert.equal(s.phase, 'one_shot')
  assert.equal(s.action, 'bow')
  // Step through all 4 frames (160+180+240+180 = 760ms) + holdLastMs (180ms) -> settles back to `stand`
  for (let i = 0; i < 20; i++) s = stepCompanionState({ state: s, dtMs: 60, pkg: mockPkg, atlas: mockAtlas, bounds })
  assert.equal(s.phase, 'idle')
  assert.equal(s.action, 'stand')

  // Pack without walking entrance appears immediately in place
  const noWalkPkg = {
    ...mockPkg,
    intentMap: { ...mockPkg.intentMap, enter_stage: { action: 'stand', fallbackAction: 'stand' } },
  }
  const instant = createInitialCompanionState({
    conversationId: 'c2',
    characterKey: 'apothecary-diaries-s3-2026/jinshi',
    pkg: noWalkPkg,
    atlas: mockAtlas,
    bounds,
  })
  assert.equal(instant.phase, 'idle')
  assert.equal(instant.action, 'stand')
  assert.equal(instant.x, Math.round((bounds.minX + bounds.maxX) / 2))

  // Background dt spike clamp (15s pause -> treated as <= 100ms, never catches up multiple actions)
  let maomaoState = createInitialCompanionState({
    conversationId: 'c3',
    characterKey: 'apothecary-diaries-s3-2026/maomao',
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
    bounds,
    skipEntrance: true,
  })
  const mSeen = new Set()
  maomaoState = dispatchCompanionIntent({
    state: maomaoState,
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
    bounds,
    intent: 'playful_tumble',
    eventKey: 'roll-1',
    seenEventKeys: mSeen,
    triggerReason: 'playful',
  })
  assert.equal(maomaoState.phase, 'tumble')
  assert.equal(maomaoState.action, 'roll')
  const afterSpike = stepCompanionState({ state: maomaoState, dtMs: 15000, pkg: maomaoPkg, atlas: maomaoAtlas, bounds })
  assert.equal(afterSpike.phase, 'tumble') // Did NOT fast-forward through entire roll!

  // Mid-roll quiet interrupt transitions smoothly into tumble_fast_landing
  let midRoll = maomaoState
  for (let i = 0; i < 5; i++) midRoll = stepCompanionState({ state: midRoll, dtMs: 70, pkg: maomaoPkg, atlas: maomaoAtlas, bounds })
  assert.ok(midRoll.frameIndex >= 2)
  const interrupted = dispatchCompanionIntent({
    state: midRoll,
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
    bounds,
    intent: 'quiet_companion',
    eventKey: 'quiet-1',
    seenEventKeys: mSeen,
    triggerReason: 'quiet',
  })
  assert.equal(interrupted.phase, 'tumble_fast_landing')
  assert.equal(interrupted.quietMode, true)
})

test('turn matching rejects stale retry sessions and strictly verifies speak and reroll metadata', () => {
  const turns = [
    { id: 'turn-A', text: '第一句', answer: '回复A', mode: 'acting', mood: 'flustered' },
    { id: 'turn-B', text: '第二句', answer: '回复B', mode: 'acting', mood: 'calm' },
  ]
  // Stale request A finishes after wait-retry returns session containing newer turn B -> MUST return null
  assert.equal(
    matchCompanionTurn({ action: 'speak', requestId: 'turn-A', turns, scopeKey: 's', sessionId: 'sess-1' }),
    null,
  )
  // Latest turn B matches cleanly
  const matchedB = matchCompanionTurn({ action: 'speak', requestId: 'turn-B', turns, scopeKey: 's', sessionId: 'sess-1' })
  assert.equal(matchedB?.turn.id, 'turn-B')
  assert.equal(matchedB?.priorTurns.length, 1)

  // Reroll reuses turn.id and sets rerollId === requestId
  const rerolledTurns = [
    { id: 'turn-A', text: '第一句', answer: '换答后的新回复', mode: 'acting', mood: 'flustered', rerollId: 'reroll-req-2' },
  ]
  // Original speak must not match a turn already overwritten by rerollId
  assert.equal(
    matchCompanionTurn({ action: 'speak', requestId: 'turn-A', turns: rerolledTurns, scopeKey: 's', sessionId: 'sess-1' }),
    null,
  )
  // Missing rerollId or wrong rerollId -> safely discard
  assert.equal(
    matchCompanionTurn({
      action: 'reroll',
      requestId: 'reroll-req-999',
      targetId: 'turn-A',
      turns: rerolledTurns,
      scopeKey: 's',
      sessionId: 'sess-1',
    }),
    null,
  )
  const matchedReroll = matchCompanionTurn({
    action: 'reroll',
    requestId: 'reroll-req-2',
    targetId: 'turn-A',
    turns: rerolledTurns,
    scopeKey: 's',
    sessionId: 'sess-1',
  })
  assert.equal(matchedReroll?.turn.rerollId, 'reroll-req-2')
  assert.equal(matchedReroll?.dedupKey, 's|sess-1|reroll|turn-A|reroll-req-2')
})

test('context-aware intent decision handles same question under different priors, negations, and mood guards', () => {
  assert.equal(shouldStayQuiet('你先别说话，陪我一会。'), true)
  assert.equal(shouldStayQuiet('哎，先安静一会。', '点点头。'), true)
  assert.equal(shouldStayQuiet('想看看吗？'), false)
  assert.equal(shouldStayQuiet('想看看吗？', '……'), true)
  assert.equal(shouldStayQuiet('想看看吗？', '凑近瞧了瞧。'), false)
  // Same question "你想看看吗" after "我找到了稀有种子" + warm curious reply -> curious_step
  const curious = decideCompanionIntent({
    turn: { id: 't2', text: '你想看看吗', answer: '稀有种子？快拿来看看是什么品种。', cue: '眼睛一亮凑近半步', mode: 'acting', mood: 'warm' },
    userText: '你想看看吗',
    priorTurns: [{ id: 't1', text: '我找到了稀有种子', answer: '哦？从哪儿寻来的？', mode: 'acting', mood: 'calm' }],
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
  })
  assert.equal(curious.intent, 'curious_step')

  // Same question "你想看看吗" after "有人写纸条嘲笑我" -> quiet_companion (no stepping forward!)
  const distressed = decideCompanionIntent({
    turn: { id: 't2', text: '你想看看吗', answer: '拿给我看看吧，别把那些话放在心上。', mode: 'acting', mood: 'warm' },
    userText: '你想看看吗',
    priorTurns: [{ id: 't1', text: '有人写纸条嘲笑我', answer: '……写什么了？', mode: 'acting', mood: 'calm' }],
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
  })
  assert.equal(distressed.intent, 'quiet_companion')

  // Pure gentle comfort with warm mood (no curiosity) -> stays idle
  const comfort = decideCompanionIntent({
    turn: { id: 't3', text: '今天有点累', answer: '辛苦了，我陪你坐一会儿就好。', mode: 'acting', mood: 'warm' },
    userText: '今天有点累',
    priorTurns: [],
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
  })
  assert.equal(comfort.intent, 'idle_rest')

  // Negation "别打滚" -> quiet_companion, never playful_tumble
  const noRoll = decideCompanionIntent({
    turn: { id: 't4', text: '别打滚', answer: '好，我老实站着。', mode: 'acting', mood: 'calm' },
    userText: '别打滚',
    priorTurns: [],
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
  })
  assert.equal(noRoll.intent, 'quiet_companion')

  // Explicit invitation + agreement -> playful_tumble on Maomao, idle_rest on pack without tumble
  const rollYes = decideCompanionIntent({
    turn: { id: 't5', text: '猫猫打个滚看看？', answer: '好吧，就这一次，看好了。', mode: 'acting', mood: 'warm' },
    userText: '猫猫打个滚看看？',
    priorTurns: [],
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
  })
  assert.equal(rollYes.intent, 'playful_tumble')

  const rollUnsupported = decideCompanionIntent({
    turn: { id: 't5', text: '打个滚看看？', answer: '好吧，就这一次。', mode: 'acting', mood: 'warm' },
    userText: '打个滚看看？',
    priorTurns: [],
    pkg: mockPkg,
    atlas: mockAtlas,
  })
  assert.notEqual(rollUnsupported.intent, 'playful_tumble')
  const walkOnly = decideCompanionIntent({
    turn: { id: 'no-roll', answer: '好吧，就这一次。', mode: 'acting', mood: 'warm' },
    userText: '打个滚看看？',
    priorTurns: [],
    pkg: { ...maomaoPkg, intentMap: { ...maomaoPkg.intentMap, playful_tumble: { action: 'walk' } } },
    atlas: maomaoAtlas,
  })
  assert.equal(walkOnly.intent, 'idle_rest')

  // Explicit invitation + refusal -> NOT playful_tumble
  const rollRefused = decideCompanionIntent({
    turn: { id: 't6', text: '打个滚看看？', answer: '才不要，正经点说话。', mode: 'acting', mood: 'calm' },
    userText: '打个滚看看？',
    priorTurns: [],
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
  })
  assert.notEqual(rollRefused.intent, 'playful_tumble')

  // Reader saying they are blushing does NOT trigger bashful_react unless character mood is flustered
  const readerBlush = decideCompanionIntent({
    turn: { id: 't7', text: '我脸红了', answer: '发烧了？让我把把脉。', mode: 'acting', mood: 'calm' },
    userText: '我脸红了',
    priorTurns: [],
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
  })
  assert.equal(readerBlush.intent, 'idle_rest')

  // Ellipsis-only reply -> quiet_companion
  const silence = decideCompanionIntent({
    turn: { id: 't8', text: '你在想什么？', answer: '……', mode: 'acting', mood: 'flustered' },
    userText: '你在想什么？',
    priorTurns: [],
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
  })
  assert.equal(silence.intent, 'quiet_companion')
})

test('conversation tracker survives guest promotion without re-entry and resets on account switch or restart', () => {
  const tracker = new CompanionConversationTracker()
  const base = {
    accountId: undefined,
    guestId: undefined,
    work: 'apothecary-diaries-s3-2026',
    chapter: 'episode-12',
    revision: 1,
    sceneId: 'after-banquet',
    rawSceneCharacter: 'cast-941326814856',
    sessionId: undefined,
    initialTurnCount: 0,
  }

  const s1 = tracker.sync(base)
  assert.equal(s1.skipEntrance, false)
  tracker.markEntered(s1.localConversationId)

  // First send creates guest ID + session in place -> SAME conversationId, skipEntrance stays true!
  tracker.bindCreatedSessionInPlace('sess-1', 'guest-uuid-1')
  const s2 = tracker.sync({ ...base, guestId: 'guest-uuid-1', sessionId: 'sess-1', initialTurnCount: 1 })
  assert.equal(s2.localConversationId, s1.localConversationId)
  assert.equal(s2.skipEntrance, true)

  // Account login changes reader identity -> NEW conversationId, skipEntrance true because session exists
  const s3 = tracker.sync({ ...base, accountId: 'acct-1', guestId: undefined, sessionId: 'sess-1', initialTurnCount: 1 })
  assert.notEqual(s3.localConversationId, s1.localConversationId)
  assert.equal(s3.skipEntrance, true)

  // Explicit restart on same scene -> NEW conversationId, fresh entrance allowed
  tracker.restartScene()
  const s4 = tracker.sync({ ...base, accountId: 'acct-1', guestId: undefined, sessionId: undefined, initialTurnCount: 0 })
  assert.notEqual(s4.localConversationId, s3.localConversationId)
  assert.equal(s4.skipEntrance, false)

  // Resume existing session -> skipEntrance true, clears pending
  tracker.prepareResume('sess-2')
  const s5 = tracker.sync({ ...base, accountId: 'acct-1', guestId: undefined, sessionId: 'sess-2', initialTurnCount: 2 })
  assert.equal(s5.skipEntrance, true)
})

test('remote CDN manifest URL validator enforces approved media/image origins and parses v1 manifests', () => {
  // Approved relative companion CDN path resolves against mediaOrigin
  assert.equal(
    resolveApprovedCompanionUrl('/published/v1/companions/packs/apothecary-diaries-s3-2026/jinshi/v1-abcdef012345/atlas.png'),
    'https://media.folio.example/published/v1/companions/packs/apothecary-diaries-s3-2026/jinshi/v1-abcdef012345/atlas.png',
  )
  // Approved /i/<sha256> resolves against imageOrigin
  const digest = 'a'.repeat(64)
  assert.equal(resolveApprovedCompanionUrl(`/i/${digest}`), `https://img.folio.example/i/${digest}`)
  // Rejects path traversal, query strings, third-party origins, and non-companion paths
  assert.equal(resolveApprovedCompanionUrl('/published/v1/companions/../secret.json'), null)
  assert.equal(resolveApprovedCompanionUrl('/published/v1/companions/manifest.json?foo=1'), null)
  assert.equal(resolveApprovedCompanionUrl('https://evil.example/published/v1/companions/atlas.png'), null)
  assert.equal(resolveApprovedCompanionUrl('https://media.folio.example/other/atlas.png'), null)
  assert.equal(resolveApprovedCompanionUrl('javascript:alert(1)'), null)

  // Manifest parsing keeps valid entries and drops tampered/unapproved entries
  const parsed = parseCompanionManifest({
    schemaVersion: 1,
    manifestVersion: 7,
    updatedAt: '2026-12-26T00:00:00Z',
    enabled: true,
    packs: {
      'apothecary-diaries-s3-2026/jinshi': {
        workId: 'apothecary-diaries-s3-2026',
        characterId: 'jinshi',
        displayName: '壬氏',
        assetVersion: '2026.12.26-v1',
        packSha256: 'b'.repeat(64),
        packUrl: '/published/v1/companions/packs/apothecary-diaries-s3-2026/jinshi/2026.12.26-v1-bbbbbbbbbbbb/pack.json',
        atlasUrl: '/published/v1/companions/packs/apothecary-diaries-s3-2026/jinshi/2026.12.26-v1-bbbbbbbbbbbb/atlas.png',
        fallbackUrl: '/published/v1/companions/packs/apothecary-diaries-s3-2026/jinshi/2026.12.26-v1-bbbbbbbbbbbb/fallback.png',
      },
      'apothecary-diaries-s3-2026/bad': {
        workId: 'apothecary-diaries-s3-2026',
        characterId: 'bad',
        displayName: 'Bad',
        assetVersion: 'v1',
        packSha256: 'c'.repeat(64),
        packUrl: 'https://evil.example/published/v1/companions/pack.json',
        atlasUrl: '/published/v1/companions/atlas.png',
        fallbackUrl: '/published/v1/companions/fallback.png',
      },
    },
  })
  assert.ok(parsed)
  assert.equal(parsed.enabled, true)
  assert.equal(parsed.manifestVersion, 7)
  assert.ok(parsed.packs['apothecary-diaries-s3-2026/jinshi'])
  assert.equal(parsed.packs['apothecary-diaries-s3-2026/bad'], undefined)

  // Manifest-driven allowlist permits any character key without frontend rebuild
  const manifestCfg = { enabled: true, allowlist: ['manifest'], manifestUrl: 'https://media.folio.example/published/v1/companions/manifest.json', source: 'build' }
  assert.equal(isManifestDrivenAllowlist(manifestCfg), true)
  assert.equal(isCompanionAllowed('apothecary-diaries-s3-2026/jinshi', manifestCfg), true)
})

test('playground trajectory validation catches mid-segment obstacles and parabolic apex collisions', () => {
  const bounds = { x: 0, y: 0, w: 940, h: 520 }
  // Mid-segment obstacle blocks straight horizontal path
  const midObstacle = [{ x: 300, y: 310, w: 60, h: 90, kind: 'prose' }]
  const hitStraight = validateTrajectorySegment({
    x0: 140,
    y0: 380,
    x1: 500,
    y1: 380,
    arcHeight: 0,
    bodyWidthPx: 52,
    bodyHeightPx: 84,
    forbidden: midObstacle,
    boundsRect: bounds,
  })
  assert.equal(hitStraight.safe, false)
  assert.equal(hitStraight.reason, 'trajectory_hits_forbidden')

  // Parabolic jump apex hits overhead bubble/header even when start and end are clear!
  const overhead = [{ x: 240, y: 210, w: 120, h: 48, kind: 'bubble' }]
  const ext = parabolicArcExtrema(180, 380, 420, 380, 75)
  assert.equal(ext.apexU, 0.5)
  assert.equal(ext.apexY, 305)
  const hitApex = validateTrajectorySegment({
    x0: 180,
    y0: 380,
    x1: 420,
    y1: 380,
    arcHeight: 75,
    bodyWidthPx: 52,
    bodyHeightPx: 84,
    forbidden: overhead,
    boundsRect: bounds,
  })
  assert.equal(hitApex.safe, false)
  assert.equal(hitApex.reason, 'trajectory_hits_forbidden')

  // Lower safe jump clears the overhead block cleanly
  const safeJump = validateTrajectorySegment({
    x0: 180,
    y0: 380,
    x1: 420,
    y1: 380,
    arcHeight: 34,
    bodyWidthPx: 52,
    bodyHeightPx: 84,
    forbidden: overhead,
    boundsRect: bounds,
  })
  assert.equal(safeJump.safe, true)
})

test('playground layout discovers Zone A, Zone B short bubble peek, Zone C wide corridors, and rejects squeezed long bubbles', () => {
  const desktopLayout = buildPlaygroundLayout({
    layoutVersion: 1,
    rootWidth: 980,
    rootHeight: 540,
    visibleRect: { x: 0, y: 0, w: 980, h: 540 },
    stageRect: { x: 100, y: 310, w: 780, h: 94 },
    bodyRect: { x: 20, y: 64, w: 940, h: 240 },
    bodyVisibleRect: { x: 20, y: 64, w: 940, h: 240 },
    inputBoxRect: { x: 100, y: 406, w: 780, h: 112 },
    bubbleRects: [{ x: 740, y: 80, w: 200, h: 48 }], // short question bubble on right!
    proseForbidden: [{ x: 20, y: 164, w: 620, h: 110 }], // 65ch answer on left -> 280px open corridor on right!
    controlForbidden: [{ x: 800, y: 372, w: 76, h: 28 }],
    inputForbidden: [{ x: 100, y: 406, w: 780, h: 112 }],
    headerForbidden: [{ x: 0, y: 0, w: 980, h: 58 }],
    overlayForbidden: [],
    display: maomaoPkg.display,
  })
  assert.ok(desktopLayout.stageAnchor, 'Zone A stage anchor should exist')
  assert.ok(desktopLayout.bubbleAnchors.length >= 1, 'Zone B short bubble peek anchor should exist')
  assert.ok(desktopLayout.corridorAnchors.length >= 1, 'Zone C desktop corridor anchor should exist')
  const bubbleA = desktopLayout.bubbleAnchors[0]
  assert.equal(bubbleA.outsideStage, true)
  // Bubble clip mask strictly stops left of the bubble (zero pixels inside bubble!)
  assert.ok(bubbleA.clipRect.x + bubbleA.clipRect.w <= 740 - 2)
  assert.equal(rectsIntersect(bubbleA.clipRect, { x: 740, y: 80, w: 200, h: 48 }), false)

  // Squeezed mobile long question bubble (>90% width) -> Zone B cleanly excluded with degrade reason!
  const squeezedMobile = buildPlaygroundLayout({
    layoutVersion: 2,
    rootWidth: 360,
    rootHeight: 500,
    visibleRect: { x: 0, y: 0, w: 360, h: 500 },
    stageRect: { x: 12, y: 290, w: 336, h: 90 },
    bodyRect: { x: 16, y: 60, w: 328, h: 220 },
    bodyVisibleRect: { x: 16, y: 60, w: 328, h: 220 },
    inputBoxRect: { x: 12, y: 382, w: 336, h: 104 },
    bubbleRects: [{ x: 40, y: 74, w: 300, h: 72 }], // leaves only 24px on left!
    proseForbidden: [{ x: 16, y: 160, w: 320, h: 110 }],
    controlForbidden: [{ x: 260, y: 350, w: 84, h: 26 }],
    inputForbidden: [{ x: 12, y: 382, w: 336, h: 104 }],
    headerForbidden: [{ x: 0, y: 0, w: 360, h: 56 }],
    overlayForbidden: [],
    display: maomaoPkg.display,
  })
  assert.equal(squeezedMobile.bubbleAnchors.length, 0)
  assert.ok(squeezedMobile.degradeReasons.includes('bubble_left_too_narrow'))
})

test('playground time consistency holds within <=2 CSS px across 30/60/120Hz and never fast-forwards after 5s hide', () => {
  const layout = buildPlaygroundLayout({
    layoutVersion: 1,
    rootWidth: 980,
    rootHeight: 520,
    visibleRect: { x: 0, y: 0, w: 980, h: 520 },
    stageRect: { x: 100, y: 300, w: 780, h: 94 },
    bodyRect: { x: 20, y: 64, w: 940, h: 220 },
    bodyVisibleRect: { x: 20, y: 64, w: 940, h: 220 },
    inputBoxRect: { x: 100, y: 396, w: 780, h: 110 },
    bubbleRects: [],
    proseForbidden: [],
    controlForbidden: [{ x: 780, y: 364, w: 96, h: 28 }],
    inputForbidden: [{ x: 100, y: 396, w: 780, h: 110 }],
    headerForbidden: [{ x: 0, y: 0, w: 980, h: 58 }],
    overlayForbidden: [],
    display: maomaoPkg.display,
  })

  const runAtFps = (fps) => {
    const dt = 1000 / fps
    const director = new PlaygroundDirector({
      conversationId: 'conv-fps',
      seed: 42,
      forcedScene: 'dual_chase',
      nowMs: 0,
    })
    let snapAt1200 = null
    for (let t = 0; t <= 1600; t += dt) {
      const snap = director.step({
        nowMs: t,
        layout,
        pkg: maomaoPkg,
        atlas: maomaoAtlas,
        visible: true,
        docHidden: false,
        reducedMotion: false,
        editingActive: false,
        scrolling: false,
        readingHistory: false,
        hasDraft: false,
        modalOrMenuOpen: false,
        quietMode: false,
        forcedScene: 'dual_chase',
      })
      if (!snapAt1200 && t >= 1200) snapAt1200 = snap
    }
    return snapAt1200
  }

  const s30 = runAtFps(30)
  const s60 = runAtFps(60)
  const s120 = runAtFps(120)
  assert.ok(s30 && s60 && s120)
  assert.ok(Math.abs(s30.footX - s60.footX) <= 2, `30Hz vs 60Hz footX drift: ${s30.footX} vs ${s60.footX}`)
  assert.ok(Math.abs(s60.footX - s120.footX) <= 2, `60Hz vs 120Hz footX drift: ${s60.footX} vs ${s120.footX}`)

  // Mid-scene 5s background hide -> cancels cleanly without fast-forwarding or completing scene!
  const hideDir = new PlaygroundDirector({
    conversationId: 'conv-hide',
    seed: 42,
    forcedScene: 'pouch_leak',
    nowMs: 0,
  })
  const started = hideDir.step({
    nowMs: 500,
    layout,
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
    visible: true,
    docHidden: false,
    reducedMotion: false,
    editingActive: false,
    scrolling: false,
    readingHistory: false,
    hasDraft: false,
    modalOrMenuOpen: false,
    quietMode: false,
    forcedScene: 'pouch_leak',
  })
  assert.equal(started.sceneId, 'pouch_leak')
  const hiddenSnap = hideDir.step({
    nowMs: 900,
    layout,
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
    visible: true,
    docHidden: true,
    reducedMotion: false,
    editingActive: false,
    scrolling: false,
    readingHistory: false,
    hasDraft: false,
    modalOrMenuOpen: false,
    quietMode: false,
  })
  assert.equal(hiddenSnap.needsContinuousRaf, false)
  assert.equal(hiddenSnap.nextWakeMs, null)
  const resumedSnap = hideDir.step({
    nowMs: 5900,
    layout,
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
    visible: true,
    docHidden: false,
    reducedMotion: false,
    editingActive: false,
    scrolling: false,
    readingHistory: false,
    hasDraft: false,
    modalOrMenuOpen: false,
    quietMode: false,
  })
  assert.equal(resumedSnap.completedScenes, 0)
  assert.equal(resumedSnap.sceneId, null)
})

test('P1 off_duty_run executes >=2 run cycles, brake, and parabolic jump with P1 pack, and degrades cleanly on v1 pack', () => {
  const desktopLayout = buildPlaygroundLayout({
    layoutVersion: 1,
    rootWidth: 980,
    rootHeight: 540,
    visibleRect: { x: 0, y: 0, w: 980, h: 540 },
    stageRect: { x: 100, y: 310, w: 780, h: 94 },
    bodyRect: { x: 20, y: 64, w: 940, h: 240 },
    bodyVisibleRect: { x: 20, y: 64, w: 940, h: 240 },
    inputBoxRect: { x: 100, y: 406, w: 780, h: 112 },
    bubbleRects: [{ x: 740, y: 80, w: 200, h: 48 }],
    proseForbidden: [{ x: 20, y: 164, w: 580, h: 110 }],
    controlForbidden: [{ x: 800, y: 372, w: 76, h: 28 }],
    inputForbidden: [{ x: 100, y: 406, w: 780, h: 112 }],
    headerForbidden: [{ x: 0, y: 0, w: 980, h: 58 }],
    overlayForbidden: [],
    display: p1MaomaoPkg.display,
  })

  // 1. Old v1 24-frame pack MUST NOT fake run/jump with walk/roll!
  const v1Dir = new PlaygroundDirector({
    conversationId: 'conv-v1',
    seed: 101,
    forcedScene: 'off_duty_run',
    nowMs: 0,
  })
  const v1Snap = v1Dir.step({
    nowMs: 450,
    layout: desktopLayout,
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
    visible: true,
    docHidden: false,
    reducedMotion: false,
    editingActive: false,
    scrolling: false,
    readingHistory: false,
    hasDraft: false,
    modalOrMenuOpen: false,
    quietMode: false,
    forcedScene: 'off_duty_run',
  })
  assert.equal(v1Snap.sceneId, null)
  assert.ok(v1Snap.degradeReasons.includes('missing_run_jump_frames'))
  assert.equal(v1Snap.capabilities.hasRun, false)

  // 2. P1 pack executes full-body run outside topSlot stage with >=2 run cycles, brake, and airborne jump!
  const p1Dir = new PlaygroundDirector({
    conversationId: 'conv-p1',
    seed: 101,
    forcedScene: 'off_duty_run',
    nowMs: 0,
  })
  const seenActions = new Set()
  let maxRunCycles = 0
  let sawAirborneLift = false
  let sawOutsideStageRun = false
  let sawBrake = false
  for (let t = 0; t <= 4200; t += 40) {
    const snap = p1Dir.step({
      nowMs: t,
      layout: desktopLayout,
      pkg: p1MaomaoPkg,
      atlas: p1MaomaoAtlas,
      visible: true,
      docHidden: false,
      reducedMotion: false,
      editingActive: false,
      scrolling: false,
      readingHistory: false,
      hasDraft: false,
      modalOrMenuOpen: false,
      quietMode: false,
      forcedScene: 'off_duty_run',
    })
    seenActions.add(snap.action)
    if (snap.runCycles > maxRunCycles) maxRunCycles = snap.runCycles
    if (snap.action === 'jump' && snap.actorShadow && snap.actorShadow.liftPx > 12) sawAirborneLift = true
    if (snap.action === 'brake') sawBrake = true
    if (snap.action === 'run' && snap.anchorZone === 'corridor') sawOutsideStageRun = true
  }
  assert.ok(seenActions.has('run'), 'expected run action')
  assert.ok(seenActions.has('brake'), 'expected brake action')
  assert.ok(seenActions.has('jump'), 'expected jump action')
  assert.ok(maxRunCycles >= 2, `expected >= 2 run cycles, got ${maxRunCycles}`)
  assert.equal(sawAirborneLift, true, 'expected real airborne jump lift with ground shadow')
  assert.equal(sawBrake, true, 'expected supported brake turn')
  assert.equal(sawOutsideStageRun, true, 'expected full-body run outside topSlot stage in Zone C corridor')
})

test('exploration signal adapter handles immediate completion, streaming dedup, history baseline, retry, and errors', () => {
  const adapter = new ExplorationSignalAdapter()
  // Restored history conversation establishes silent baseline (zero completion signal!)
  const hist = adapter.observe({
    conversationId: 'conv-1',
    turns: [{ id: 'old-1', status: 'completed' }],
    hasAttempt: false,
    busy: false,
    hasError: false,
    creditsExhausted: false,
    trialExhausted: false,
    missingSession: false,
  })
  assert.equal(hist.kind, 'idle')

  // Local send -> waiting -> streaming running -> completed emits ONCE!
  adapter.noteLocalSend('conv-1', 'q-1')
  assert.equal(
    adapter.observe({
      conversationId: 'conv-1',
      turns: [{ id: 'old-1', status: 'completed' }, { id: 'q-1', status: 'running' }],
      hasAttempt: false,
      busy: false,
      hasError: false,
      creditsExhausted: false,
      trialExhausted: false,
      missingSession: false,
    }).kind,
    'waiting',
  )
  const done1 = adapter.observe({
    conversationId: 'conv-1',
    turns: [{ id: 'old-1', status: 'completed' }, { id: 'q-1', status: 'completed' }],
    hasAttempt: false,
    busy: false,
    hasError: false,
    creditsExhausted: false,
    trialExhausted: false,
    missingSession: false,
  })
  assert.equal(done1.kind, 'completed')
  assert.ok(done1.readingCooldownMs >= 6000)
  // Duplicate snapshot for same turn MUST NOT re-trigger completion!
  assert.equal(
    adapter.observe({
      conversationId: 'conv-1',
      turns: [{ id: 'old-1', status: 'completed' }, { id: 'q-1', status: 'completed' }],
      hasAttempt: false,
      busy: false,
      hasError: false,
      creditsExhausted: false,
      trialExhausted: false,
      missingSession: false,
    }).kind,
    'idle',
  )

  // Failed / interrupted / error turns -> suppressed, ZERO celebration!
  adapter.noteLocalSend('conv-1', 'q-2')
  assert.equal(
    adapter.observe({
      conversationId: 'conv-1',
      turns: [{ id: 'q-2', status: 'failed' }],
      hasAttempt: false,
      busy: false,
      hasError: false,
      creditsExhausted: false,
      trialExhausted: false,
      missingSession: false,
    }).kind,
    'suppressed',
  )

  // Retry allocates new seq and succeeds cleanly once
  adapter.noteLocalSend('conv-1', 'q-2')
  assert.equal(
    adapter.observe({
      conversationId: 'conv-1',
      turns: [{ id: 'q-2', status: 'completed' }],
      hasAttempt: false,
      busy: false,
      hasError: false,
      creditsExhausted: false,
      trialExhausted: false,
      missingSession: false,
    }).kind,
    'completed',
  )

  // Conversation switch discards pending tickets immediately
  adapter.noteLocalSend('conv-1', 'q-3')
  assert.equal(
    adapter.observe({
      conversationId: 'conv-2',
      turns: [{ id: 'q-3', status: 'completed' }],
      hasAttempt: false,
      busy: false,
      hasError: false,
      creditsExhausted: false,
      trialExhausted: false,
      missingSession: false,
    }).kind,
    'idle',
  )
})

test('effects signature stays identical when props/trails do not change and respects 1.5M backing pixel cap', () => {
  const layout = buildPlaygroundLayout({
    layoutVersion: 1,
    rootWidth: 980,
    rootHeight: 500,
    visibleRect: { x: 0, y: 0, w: 980, h: 500 },
    stageRect: { x: 100, y: 300, w: 780, h: 94 },
    bodyRect: null,
    bodyVisibleRect: null,
    inputBoxRect: null,
    bubbleRects: [],
    proseForbidden: [],
    controlForbidden: [],
    inputForbidden: [],
    headerForbidden: [],
    overlayForbidden: [],
    display: maomaoPkg.display,
  })
  const sig1 = computeEffectsSignature({ layout, props: [], trails: [], actorShadow: null })
  const sig2 = computeEffectsSignature({ layout, props: [], trails: [], actorShadow: null })
  assert.equal(sig1, sig2)

  const capped = computeEffectsBackingSize(1400, 900, 3)
  assert.ok(capped.backingW * capped.backingH <= 1_550_000)
  assert.ok(capped.effectiveDpr <= 2)

  // Motion helpers sanity check: dual curve vertical separation >= 0.25 H
  const seedPt = sampleSeedBounceTrajectory({
    startX: 200,
    floorY: 380,
    bounceEdgeX: 340,
    settleX: 260,
    standingHeightPx: 84,
    elapsedMs: 600,
  })
  const leafPt = sampleLeafSCurve({
    startX: 220,
    startY: 368,
    endX: 160,
    endY: 374,
    peakRisePx: 50,
    elapsedMs: 420,
    durationMs: 1400,
  })
  assert.ok(seedPt.y - leafPt.y >= 84 * 0.25, `expected >= 0.25H vertical separation, got ${seedPt.y - leafPt.y}`)

  const jumpApex = sampleParabolicJump({
    x0: 200,
    y0: 380,
    x1: 310,
    y1: 380,
    arcHeightPx: 42,
    elapsedMs: 295, // 100ms crouch + 195ms (mid-air of 400ms)
  })
  assert.ok(jumpApex.y < 345, `expected jump apex lift, got y=${jumpApex.y}`)
  assert.equal(jumpApex.shadowY, 380)

  const stride = sampleStrideLocomotion({
    x0: 100,
    y0: 380,
    x1: 300,
    y1: 380,
    elapsedMs: 400,
    actionName: 'walk',
    actionCfg: maomaoPkg.actions.walk,
    bodyWidthPx: 52,
    speedMultiplier: 1.35,
  })
  assert.ok(stride.x > 100 && stride.x < 300)
})

test('scrolling or text selection mid-scene yields immediately and does not immediately re-fire upon release', () => {
  const layout = buildPlaygroundLayout({
    layoutVersion: 1,
    rootWidth: 980,
    rootHeight: 520,
    visibleRect: { x: 0, y: 0, w: 980, h: 520 },
    stageRect: { x: 100, y: 300, w: 780, h: 94 },
    bodyRect: { x: 20, y: 64, w: 940, h: 220 },
    bodyVisibleRect: { x: 20, y: 64, w: 940, h: 220 },
    inputBoxRect: { x: 100, y: 396, w: 780, h: 110 },
    bubbleRects: [],
    proseForbidden: [],
    controlForbidden: [{ x: 780, y: 364, w: 96, h: 28 }],
    inputForbidden: [{ x: 100, y: 396, w: 780, h: 110 }],
    headerForbidden: [{ x: 0, y: 0, w: 980, h: 58 }],
    overlayForbidden: [],
    display: maomaoPkg.display,
  })
  const baseCtx = {
    layout,
    pkg: maomaoPkg,
    atlas: maomaoAtlas,
    visible: true,
    docHidden: false,
    reducedMotion: false,
    editingActive: false,
    scrolling: false,
    readingHistory: false,
    hasDraft: false,
    modalOrMenuOpen: false,
    quietMode: false,
  }

  // Natural debut (no forcedScene) starts around 2.1-3.2s
  const dir = new PlaygroundDirector({ conversationId: 'conv-yield', seed: 99, nowMs: 0 })
  let startedAt = -1
  for (let t = 0; t <= 4000; t += 100) {
    const s = dir.step({ ...baseCtx, nowMs: t })
    if (s.sceneId === 'pouch_leak') {
      startedAt = t
      break
    }
  }
  assert.ok(startedAt >= 2000 && startedAt <= 3500, `Expected natural debut in 2-3.5s, got ${startedAt}`)

  // Interrupt mid-scene with scrolling -> immediately paused, props/hitbox cleared
  const scrolled = dir.step({ ...baseCtx, nowMs: startedAt + 300, scrolling: true })
  assert.equal(scrolled.stage, 'paused')
  assert.equal(scrolled.sceneId, null)
  assert.equal(scrolled.props.length, 0)
  assert.equal(scrolled.hitbox, null)
  assert.ok(scrolled.degradeReasons.includes('scrolling_yield'))

  // After scrolling settles 200ms later -> stays calmly in waiting (NEVER immediately re-fires!)
  const settled = dir.step({ ...baseCtx, nowMs: startedAt + 500, scrolling: false })
  assert.equal(settled.stage, 'waiting')
  assert.equal(settled.sceneId, null)

  // Interrupt a tap scene with text selection (`modalOrMenuOpen: true`) -> immediately yields with overlay_yield
  assert.equal(dir.triggerTap({ ...baseCtx, nowMs: startedAt + 1200 }), true)
  const tapActive = dir.step({ ...baseCtx, nowMs: startedAt + 1250 })
  assert.equal(tapActive.sceneId, 'tap_caught')
  const selected = dir.step({ ...baseCtx, nowMs: startedAt + 1300, modalOrMenuOpen: true })
  assert.equal(selected.stage, 'paused')
  assert.equal(selected.sceneId, null)
  assert.equal(selected.props.length, 0)
  assert.equal(selected.hitbox, null)
  assert.ok(selected.degradeReasons.includes('overlay_yield'))

  // Clearing selection stays calmly in waiting
  const afterSel = dir.step({ ...baseCtx, nowMs: startedAt + 1500, modalOrMenuOpen: false })
  assert.equal(afterSel.stage, 'waiting')
  assert.equal(afterSel.sceneId, null)
})
