import type {
  AsepriteAtlas,
  CharacterPackageConfig,
  ExplorationCompanionSignal,
  Facing,
  PlaygroundSceneId,
  PlaygroundStagePhase,
} from './types'
import { getAtlasAvailableTags, getTagRange } from './scheduler'
import type { ActorGroundShadow, RenderedProp } from './playground-effects'
import { intersectRects, rectIntersectsForbidden, type PlaygroundAnchor, type PlaygroundLayoutSnapshot, type Rect } from './playground-layout'
import { pruneTrailPoints, type TrailPoint } from './playground-motion'
import {
  buildBubblePeekScene,
  buildDualChaseScene,
  buildOffDutyRunScene,
  buildPouchLeakScene,
  buildStillLifeScene,
  buildTapCaughtScene,
  detectPackCapabilities,
  type ActiveScenePlan,
  type PackCapabilities,
} from './maomao-scenes'

export interface PlaygroundDirectorContext {
  nowMs: number
  layout: PlaygroundLayoutSnapshot | null
  pkg: CharacterPackageConfig
  atlas: AsepriteAtlas | null
  visible: boolean
  docHidden: boolean
  reducedMotion: boolean
  editingActive: boolean
  scrolling: boolean
  readingHistory: boolean
  hasDraft: boolean
  modalOrMenuOpen: boolean
  quietMode: boolean
  signal?: ExplorationCompanionSignal | null
  disabledActions?: ReadonlySet<string>
  forcedScene?: PlaygroundSceneId | null
}

export interface PlaygroundFrameSnapshot {
  stage: PlaygroundStagePhase
  sceneId: PlaygroundSceneId | null
  anchorId: string
  anchorZone: PlaygroundAnchor['zone']
  footX: number
  footY: number
  facing: Facing
  action: string
  localFrame: number
  globalFrame: number
  clipRect: Rect | null
  hiddenBehindEdge: boolean
  props: RenderedProp[]
  trails: TrailPoint[]
  actorShadow: ActorGroundShadow | null
  hitbox: Rect | null
  /** True if RAF should keep ticking; false if we can sleep via a single setTimeout until nextWakeMs */
  needsContinuousRaf: boolean
  nextWakeMs: number | null
  degradeReasons: string[]
  completedScenes: number
  runCycles: number
  brakeCount: number
  jumpCount: number
  capabilities: PackCapabilities
}

/** Deterministic Mulberry32 PRNG for reproducible tests and natural variety */
export function createSeededRng(seed: number): () => number {
  let state = (seed | 0) || 0x6d2b79f5
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const DEBUT_MIN_MS = 2100
const DEBUT_MAX_MS = 3200
const NEXT_CHANCE_MIN_MS = 7000
const NEXT_CHANCE_MAX_MS = 14500
const BIG_SCENE_COOLDOWN_MS = 20000
const MAX_BIG_SCENES_PER_MIN = 2
const EDIT_RECOVERY_DELAY_MS = 1500
const TAP_COOLDOWN_MS = 500
const CARRYOVER_PROP_TTL_MS = 18000
const MAX_NORMAL_DT_MS = 250

const BIG_SCENES = new Set<PlaygroundSceneId>(['pouch_leak', 'bubble_peek', 'dual_chase', 'off_duty_run'])

export class PlaygroundDirector {
  readonly seed: number
  private rng: () => number
  private conversationId: string
  private debutConsumed: boolean
  private activeScene: ActiveScenePlan | null = null
  private forcedScenePending: PlaygroundSceneId | null = null
  private forcedSceneConsumed = false

  // Rest position stored by anchorId + normalized ratio (Section 4.3: never long-term absolute screen coords!)
  private parkedAnchorId = 'stage'
  private parkedAnchorRatio = 0.45
  private parkedFacing: Facing = 'right'
  private idleBlinkStartMs = 0
  private nextBlinkAtMs = 2800

  // Timers & arbitration
  private lastTickMs: number | null = null
  private nextChanceAtMs = 0
  private editingReleasedAtMs: number | null = -100_000
  private wasHiddenOrInvisible = false
  private readingCooldownUntilMs = 0
  private lastHandledSignalSeq = 0
  private lastTapMs = -10000
  private tapComboCount = 0
  private dragging = false
  private dragFootX = 0

  // Short-term memory & quotas (Section 5.5)
  private recentScenes: PlaygroundSceneId[] = []
  private bigSceneTimestamps: number[] = []
  private consecutiveEmptyRolls = 0
  private completedScenes = 0
  private carryOverProp: { kind: 'leaf' | 'seed'; x: number; y: number; floorY: number; anchorId: string; expiresAtMs: number } | null = null
  private trails: TrailPoint[] = []
  private lastDegradeReasons: string[] = []
  private lastRunCycles = 0
  private lastBrakeCount = 0
  private lastJumpCount = 0

  constructor(options: {
    conversationId: string
    seed: number
    sessionRestored?: boolean
    forcedScene?: PlaygroundSceneId | null
    nowMs: number
  }) {
    this.conversationId = options.conversationId
    this.seed = options.seed
    this.rng = createSeededRng(options.seed)
    this.debutConsumed = Boolean(options.sessionRestored)
    this.forcedScenePending = options.forcedScene ?? null
    this.idleBlinkStartMs = options.nowMs
    this.nextBlinkAtMs = options.nowMs + 2600 + Math.round(this.rng() * 1400)
    this.scheduleNextChance(options.nowMs, !this.debutConsumed)
  }

  getConversationId(): string {
    return this.conversationId
  }

  private scheduleNextChance(nowMs: number, isDebut: boolean, hasDraft = false): void {
    if (this.forcedScenePending && !this.forcedSceneConsumed) {
      // Forced loopback scene triggers promptly once preconditions hold
      this.nextChanceAtMs = nowMs + 350
      return
    }
    if (isDebut) {
      this.nextChanceAtMs = nowMs + DEBUT_MIN_MS + Math.round(this.rng() * (DEBUT_MAX_MS - DEBUT_MIN_MS))
      return
    }
    const baseDelay = NEXT_CHANCE_MIN_MS + Math.round(this.rng() * (NEXT_CHANCE_MAX_MS - NEXT_CHANCE_MIN_MS))
    const draftFactor = hasDraft ? 1.6 : 1
    // Gradually slow down after many autonomous scenes without interaction
    const fatigueFactor = 1 + Math.min(0.8, this.completedScenes * 0.12)
    this.nextChanceAtMs = nowMs + Math.round(baseDelay * draftFactor * fatigueFactor)
  }

  private resolveParkedPoint(layout: PlaygroundLayoutSnapshot): {
    anchor: PlaygroundAnchor
    footX: number
    footY: number
  } {
    const anchor =
      layout.anchors.find(a => a.id === this.parkedAnchorId) ??
      layout.stageAnchor ??
      layout.anchors[0]
    if (!anchor) {
      return {
        anchor: {
          id: 'stage',
          zone: 'stage',
          minX: 20,
          maxX: Math.max(20, layout.rootWidth - 20),
          floorY: Math.round(layout.stageRect.y + layout.stageRect.h),
          availableHeight: Math.round(layout.stageRect.h),
          clipRect: layout.visibleRect,
          allowedFacings: ['right', 'left'],
          layoutVersion: layout.layoutVersion,
          peekOnly: false,
          outsideStage: false,
        },
        footX: Math.round(layout.stageRect.x + layout.stageRect.w * 0.45),
        footY: Math.round(layout.stageRect.y + layout.stageRect.h),
      }
    }
    const footX = Math.round(anchor.minX + (anchor.maxX - anchor.minX) * this.parkedAnchorRatio)
    return { anchor, footX, footY: anchor.floorY }
  }

  private saveParkedPoint(anchor: PlaygroundAnchor, footX: number, facing: Facing): void {
    this.parkedAnchorId = anchor.id
    const span = Math.max(1, anchor.maxX - anchor.minX)
    this.parkedAnchorRatio = Math.max(0, Math.min(1, (footX - anchor.minX) / span))
    this.parkedFacing = facing
  }

  /**
   * Computes a safe ~44x44 CSS px hitbox over the visible torso ONLY when standing/paused
   * inside a safe zone, strictly clipped and guaranteed not to intersect any interactive control.
   */
  private computeSafeHitbox(
    footX: number,
    footY: number,
    clipRect: Rect | null,
    layout: PlaygroundLayoutSnapshot,
    allowHitbox: boolean,
    hiddenBehindEdge: boolean,
  ): Rect | null {
    if (!allowHitbox || hiddenBehindEdge) return null
    const size = 44
    const torsoCenterY = footY - Math.round(layout.displayHeightPx * 0.56)
    let box: Rect = {
      x: Math.round(footX - size * 0.5),
      y: Math.round(torsoCenterY - size * 0.5),
      w: size,
      h: size,
    }
    if (clipRect) {
      const clipped = intersectRects(box, clipRect)
      if (!clipped || clipped.w < 22 || clipped.h < 22) return null
      box = clipped
    }
    const controlForbidden = layout.forbidden.filter(
      f => f.kind === 'control' || f.kind === 'input' || f.kind === 'overlay' || f.kind === 'bubble',
    )
    if (rectIntersectsForbidden(box, controlForbidden)) {
      return null
    }
    return box
  }

  /** Interrupts current activity immediately on user yield signals (editing, scrolling, hidden, etc.) */
  cancelActive(nowMs: number, returnToStage = true): void {
    this.activeScene = null
    this.trails = []
    this.dragging = false
    if (returnToStage) {
      this.parkedAnchorId = 'stage'
      this.parkedAnchorRatio = 0.42
    }
    this.lastTickMs = nowMs
  }

  /** Begin horizontal drag on Stage A only (Section 5.6: never free-drag cross-region) */
  beginStageDrag(footX: number, layout: PlaygroundLayoutSnapshot): boolean {
    if (!layout.stageAnchor) return false
    if (this.parkedAnchorId !== 'stage' && this.activeScene?.anchorZone !== 'stage') {
      return false
    }
    this.activeScene = null
    this.trails = []
    this.dragging = true
    this.dragFootX = Math.max(layout.stageAnchor.minX, Math.min(layout.stageAnchor.maxX, footX))
    this.parkedAnchorId = 'stage'
    return true
  }

  updateStageDrag(footX: number, facing: Facing, layout: PlaygroundLayoutSnapshot): void {
    if (!this.dragging || !layout.stageAnchor) return
    this.dragFootX = Math.max(layout.stageAnchor.minX, Math.min(layout.stageAnchor.maxX, footX))
    this.parkedFacing = facing
    this.saveParkedPoint(layout.stageAnchor, this.dragFootX, facing)
  }

  endStageDrag(nowMs: number, layout: PlaygroundLayoutSnapshot): void {
    if (!this.dragging) return
    this.dragging = false
    if (layout.stageAnchor) {
      this.saveParkedPoint(layout.stageAnchor, this.dragFootX, this.parkedFacing)
    }
    this.scheduleNextChance(nowMs, false)
  }

  /**
   * User tap / fixed "逗猫猫" trigger (Section 5.4 & 5.6):
   * - Debounced at 500ms; never stacks multiple scenes or spawns duplicate actors
   * - Consumes debut if triggered early
   * - Can interrupt background play immediately (<100ms prop feedback)
   */
  triggerTap(ctx: PlaygroundDirectorContext, side?: 'left' | 'right'): boolean {
    if (!ctx.visible || ctx.docHidden || !ctx.layout || ctx.editingActive || ctx.scrolling || ctx.quietMode) {
      return false
    }
    if (ctx.nowMs - this.lastTapMs < TAP_COOLDOWN_MS) {
      return false
    }
    if (ctx.reducedMotion) {
      // Static expression nudge allowed in reduced-motion without starting RAF clock
      this.lastTapMs = ctx.nowMs
      this.parkedFacing = this.parkedFacing === 'right' ? 'left' : 'right'
      return true
    }

    const available = getAtlasAvailableTags(ctx.atlas)
    const caps = detectPackCapabilities(ctx.pkg, available, ctx.disabledActions)

    if (ctx.nowMs - this.lastTapMs <= 8000) {
      this.tapComboCount += 1
    } else {
      this.tapComboCount = 1
    }
    this.lastTapMs = ctx.nowMs
    this.debutConsumed = true

    const parked = this.resolveParkedPoint(ctx.layout)
    let curX = parked.footX
    let curAnchorId = parked.anchor.id
    if (this.activeScene) {
      const sample = this.activeScene.evaluate(ctx.nowMs - this.activeScene.startTimeMs, ctx.pkg, ctx.layout)
      curX = sample.footX
      curAnchorId = sample.anchorId
    }

    const plan = buildTapCaughtScene({
      layout: ctx.layout,
      pkg: ctx.pkg,
      caps,
      currentX: curX,
      currentAnchorId: curAnchorId,
      tapClientSide: side,
      comboCount: this.tapComboCount,
      seed: this.seed + this.tapComboCount * 31,
      nowMs: ctx.nowMs,
    })
    if (!plan) return false

    this.activeScene = plan
    this.trails = []
    this.lastTickMs = ctx.nowMs
    return true
  }

  private canRunBigScene(nowMs: number): boolean {
    this.bigSceneTimestamps = this.bigSceneTimestamps.filter(ts => nowMs - ts < 60000)
    if (this.bigSceneTimestamps.length >= MAX_BIG_SCENES_PER_MIN) return false
    const lastBig = this.bigSceneTimestamps[this.bigSceneTimestamps.length - 1]
    if (lastBig !== undefined && nowMs - lastBig < BIG_SCENE_COOLDOWN_MS) return false
    return true
  }

  private pickNextScene(ctx: PlaygroundDirectorContext, caps: PackCapabilities): ActiveScenePlan | null {
    const layout = ctx.layout!
    const parked = this.resolveParkedPoint(layout)
    const degradeOut: string[] = [...layout.degradeReasons]

    // 1. Explicit loopback-only forced scene (skips lottery, NEVER bypasses visibility/input/capabilities/obstacles!)
    const requested = ctx.forcedScene ?? (this.forcedSceneConsumed ? null : this.forcedScenePending)
    if (requested && !this.forcedSceneConsumed) {
      let plan: ActiveScenePlan | null = null
      const sceneSeed = this.seed
      if (requested === 'pouch_leak') {
        plan = buildPouchLeakScene({
          layout,
          pkg: ctx.pkg,
          caps,
          startX: parked.footX,
          startFacing: this.parkedFacing,
          seed: sceneSeed,
          nowMs: ctx.nowMs,
        })
      } else if (requested === 'bubble_peek') {
        plan = buildBubblePeekScene({
          layout,
          pkg: ctx.pkg,
          caps,
          startX: parked.footX,
          startAnchorId: parked.anchor.id,
          seed: sceneSeed,
          nowMs: ctx.nowMs,
        })
      } else if (requested === 'dual_chase') {
        plan = buildDualChaseScene({
          layout,
          pkg: ctx.pkg,
          caps,
          startX: parked.footX,
          seed: sceneSeed,
          nowMs: ctx.nowMs,
          degradeReasonsOut: degradeOut,
        })
      } else if (requested === 'still_life') {
        plan = buildStillLifeScene({
          layout,
          pkg: ctx.pkg,
          startX: parked.footX,
          seed: sceneSeed,
          nowMs: ctx.nowMs,
        })
      } else if (requested === 'off_duty_run') {
        plan = buildOffDutyRunScene({
          layout,
          pkg: ctx.pkg,
          caps,
          startX: parked.footX,
          seed: sceneSeed,
          nowMs: ctx.nowMs,
          degradeReasonsOut: degradeOut,
        })
      } else if (requested === 'tap_caught') {
        plan = buildTapCaughtScene({
          layout,
          pkg: ctx.pkg,
          caps,
          currentX: parked.footX,
          currentAnchorId: parked.anchor.id,
          comboCount: 1,
          seed: sceneSeed,
          nowMs: ctx.nowMs,
        })
      }
      this.lastDegradeReasons = [...new Set(degradeOut)]
      if (plan) {
        this.forcedSceneConsumed = true
        this.debutConsumed = true
        return plan
      }
      // Preconditions not met yet (e.g. waiting for bubble to appear) -> stay idle & record reasons
      return null
    }

    // 2. First-session debut: pouch_leak once per new local session
    if (!this.debutConsumed) {
      const debutPlan = buildPouchLeakScene({
        layout,
        pkg: ctx.pkg,
        caps,
        startX: parked.footX,
        startFacing: this.parkedFacing,
        seed: this.seed,
        nowMs: ctx.nowMs,
      })
      this.lastDegradeReasons = [...new Set(degradeOut)]
      if (debutPlan) {
        this.debutConsumed = true
        return debutPlan
      }
    }

    // 3. Weighted lottery with memory (Section 5.5):
    //    props/still_life 35, chase/run 25, bubble_peek 20, nothing 20
    //    No repeating same scene in last 2 plays; big scenes respect 20s cooldown & max 2/min.
    const allowBig = this.canRunBigScene(ctx.nowMs)
    const candidates: Array<{ id: PlaygroundSceneId | 'none'; weight: number }> = []

    const notRecent = (id: PlaygroundSceneId) => !this.recentScenes.slice(-2).includes(id)
    const carryBonus = this.carryOverProp && this.carryOverProp.expiresAtMs > ctx.nowMs ? 12 : 0

    if (layout.stageAnchor && notRecent('still_life')) {
      candidates.push({ id: 'still_life', weight: 35 + carryBonus })
    }
    if (allowBig && caps.hasRun && caps.hasBrake && caps.hasJump && layout.corridorAnchors.length > 0 && notRecent('off_duty_run')) {
      candidates.push({ id: 'off_duty_run', weight: 30 })
    }
    if (allowBig && layout.stageAnchor && notRecent('dual_chase')) {
      candidates.push({ id: 'dual_chase', weight: 25 })
    }
    if (allowBig && layout.bubbleAnchors.length > 0 && notRecent('bubble_peek')) {
      candidates.push({ id: 'bubble_peek', weight: 22 })
    }
    if (allowBig && layout.stageAnchor && notRecent('pouch_leak')) {
      candidates.push({ id: 'pouch_leak', weight: 16 })
    }
    if (this.consecutiveEmptyRolls < 2) {
      candidates.push({ id: 'none', weight: 20 })
    }

    const totalW = candidates.reduce((acc, c) => acc + c.weight, 0)
    if (totalW <= 0) {
      this.lastDegradeReasons = [...new Set(degradeOut)]
      return null
    }

    let roll = this.rng() * totalW
    let picked: PlaygroundSceneId | 'none' = 'none'
    for (const c of candidates) {
      roll -= c.weight
      if (roll <= 0) {
        picked = c.id
        break
      }
    }

    if (picked === 'none') {
      this.consecutiveEmptyRolls += 1
      this.lastDegradeReasons = [...new Set(degradeOut)]
      return null
    }

    this.consecutiveEmptyRolls = 0
    const nextSeed = Math.floor(this.rng() * 1_000_000)
    let plan: ActiveScenePlan | null = null
    if (picked === 'still_life') {
      plan = buildStillLifeScene({ layout, pkg: ctx.pkg, startX: parked.footX, seed: nextSeed, nowMs: ctx.nowMs })
    } else if (picked === 'off_duty_run') {
      plan = buildOffDutyRunScene({
        layout,
        pkg: ctx.pkg,
        caps,
        startX: parked.footX,
        seed: nextSeed,
        nowMs: ctx.nowMs,
        degradeReasonsOut: degradeOut,
      })
    } else if (picked === 'dual_chase') {
      plan = buildDualChaseScene({
        layout,
        pkg: ctx.pkg,
        caps,
        startX: parked.footX,
        seed: nextSeed,
        nowMs: ctx.nowMs,
        degradeReasonsOut: degradeOut,
      })
    } else if (picked === 'bubble_peek') {
      plan = buildBubblePeekScene({
        layout,
        pkg: ctx.pkg,
        caps,
        startX: parked.footX,
        startAnchorId: parked.anchor.id,
        seed: nextSeed,
        nowMs: ctx.nowMs,
      })
    } else if (picked === 'pouch_leak') {
      plan = buildPouchLeakScene({
        layout,
        pkg: ctx.pkg,
        caps,
        startX: parked.footX,
        startFacing: this.parkedFacing,
        seed: nextSeed,
        nowMs: ctx.nowMs,
      })
    }

    this.lastDegradeReasons = [...new Set(degradeOut)]
    return plan
  }

  /**
   * Advances or evaluates the playground for the current monotonic timestamp `ctx.nowMs`.
   * Follows strict arbitration priority (Section 5.4) and guarantees time consistency across 30/60/120Hz.
   */
  step(ctx: PlaygroundDirectorContext): PlaygroundFrameSnapshot {
    const available = getAtlasAvailableTags(ctx.atlas)
    const caps = detectPackCapabilities(ctx.pkg, available, ctx.disabledActions)
    const defaultRange = getTagRange(ctx.atlas, ctx.pkg.defaultAction, ctx.pkg.defaultAction)

    // Priority 1: Ineligible / hidden / background / offscreen -> zero timers, zero RAF
    if (!ctx.visible || ctx.docHidden || !ctx.layout) {
      this.wasHiddenOrInvisible = true
      this.cancelActive(ctx.nowMs, false)
      return {
        stage: 'paused',
        sceneId: null,
        anchorId: 'stage',
        anchorZone: 'stage',
        footX: 0,
        footY: 0,
        facing: this.parkedFacing,
        action: ctx.pkg.defaultAction,
        localFrame: 0,
        globalFrame: defaultRange.from,
        clipRect: null,
        hiddenBehindEdge: true,
        props: [],
        trails: [],
        actorShadow: null,
        hitbox: null,
        needsContinuousRaf: false,
        nextWakeMs: null,
        degradeReasons: ctx.layout ? ctx.layout.degradeReasons : ['no_layout'],
        completedScenes: this.completedScenes,
        runCycles: this.lastRunCycles,
        brakeCount: this.lastBrakeCount,
        jumpCount: this.lastJumpCount,
        capabilities: caps,
      }
    }

    const layout = ctx.layout

    // Returning from background/hidden resets the clock base cleanly (never fast-forwards overdue timers!)
    if (this.wasHiddenOrInvisible) {
      this.wasHiddenOrInvisible = false
      this.lastTickMs = ctx.nowMs
      this.scheduleNextChance(ctx.nowMs, false, ctx.hasDraft)
    }

    // Priority 2: Reduced motion -> static parked pose on stage, ZERO animation clock & ZERO timers!
    if (ctx.reducedMotion) {
      this.cancelActive(ctx.nowMs, true)
      const parked = this.resolveParkedPoint(layout)
      return {
        stage: 'paused',
        sceneId: null,
        anchorId: parked.anchor.id,
        anchorZone: parked.anchor.zone,
        footX: parked.footX,
        footY: parked.footY,
        facing: this.parkedFacing,
        action: ctx.pkg.defaultAction,
        localFrame: 0,
        globalFrame: defaultRange.from,
        clipRect: parked.anchor.clipRect,
        hiddenBehindEdge: false,
        props: [],
        trails: [],
        actorShadow: null,
        hitbox: this.computeSafeHitbox(parked.footX, parked.footY, parked.anchor.clipRect, layout, true, false),
        needsContinuousRaf: false,
        nextWakeMs: null,
        degradeReasons: [...layout.degradeReasons, 'reduced_motion'],
        completedScenes: this.completedScenes,
        runCycles: this.lastRunCycles,
        brakeCount: this.lastBrakeCount,
        jumpCount: this.lastJumpCount,
        capabilities: caps,
      }
    }

    // Track abnormal dt stalls (>250ms, e.g. background tab wake) -> verify geometry & cancel active scene cleanly
    if (this.lastTickMs !== null && ctx.nowMs - this.lastTickMs > MAX_NORMAL_DT_MS && this.activeScene) {
      this.cancelActive(ctx.nowMs, true)
      this.scheduleNextChance(ctx.nowMs, false, ctx.hasDraft)
    }
    this.lastTickMs = ctx.nowMs

    // Priority 3: Input / scrolling / readingHistory / modal / quiet / pinchZoom -> immediate yield!
    const hardYield =
      ctx.editingActive ||
      ctx.scrolling ||
      ctx.readingHistory ||
      ctx.modalOrMenuOpen ||
      ctx.quietMode ||
      layout.pinchZoomed ||
      layout.transformFallback

    if (ctx.editingActive) {
      this.editingReleasedAtMs = null
    } else if (this.editingReleasedAtMs === null) {
      this.editingReleasedAtMs = ctx.nowMs
    }

    if (hardYield) {
      // Immediately clear cross-region actor, props, trails, and hitbox!
      // Keep static parked pose safely on Stage A (only if not scrolling away or blocked)
      const interruptedActive = Boolean(this.activeScene)
      this.activeScene = null
      this.trails = []
      this.dragging = false
      if (interruptedActive || ctx.nowMs >= this.nextChanceAtMs) {
        this.scheduleNextChance(ctx.nowMs, !this.debutConsumed && !interruptedActive, ctx.hasDraft)
      }
      if (this.parkedAnchorId !== 'stage') {
        this.parkedAnchorId = 'stage'
        this.parkedAnchorRatio = 0.42
      }
      const parked = this.resolveParkedPoint(layout)
      return {
        stage: 'paused',
        sceneId: null,
        anchorId: parked.anchor.id,
        anchorZone: parked.anchor.zone,
        footX: parked.footX,
        footY: parked.footY,
        facing: this.parkedFacing,
        action: ctx.pkg.defaultAction,
        localFrame: 0,
        globalFrame: defaultRange.from,
        clipRect: parked.anchor.clipRect,
        hiddenBehindEdge: !layout.stageAnchor,
        props: [],
        trails: [],
        actorShadow: null,
        // Withdraw hitbox during scroll/editing/modal!
        hitbox: null,
        needsContinuousRaf: false,
        nextWakeMs: null,
        degradeReasons: [
          ...layout.degradeReasons,
          ...(ctx.editingActive ? ['editing_yield'] : []),
          ...(ctx.scrolling ? ['scrolling_yield'] : []),
          ...(ctx.readingHistory ? ['reading_history_yield'] : []),
          ...(ctx.modalOrMenuOpen ? ['overlay_yield'] : []),
          ...(ctx.quietMode ? ['quiet_mode'] : []),
        ],
        completedScenes: this.completedScenes,
        runCycles: this.lastRunCycles,
        brakeCount: this.lastBrakeCount,
        jumpCount: this.lastJumpCount,
        capabilities: caps,
      }
    }

    // Priority 4a: Active horizontal drag on Stage A
    if (this.dragging && layout.stageAnchor) {
      return {
        stage: 'playing',
        sceneId: null,
        anchorId: 'stage',
        anchorZone: 'stage',
        footX: this.dragFootX,
        footY: layout.stageAnchor.floorY,
        facing: this.parkedFacing,
        action: ctx.pkg.defaultAction,
        localFrame: 0,
        globalFrame: defaultRange.from,
        clipRect: layout.stageAnchor.clipRect,
        hiddenBehindEdge: false,
        props: [],
        trails: [],
        actorShadow: null,
        hitbox: this.computeSafeHitbox(this.dragFootX, layout.stageAnchor.floorY, layout.stageAnchor.clipRect, layout, true, false),
        needsContinuousRaf: false,
        nextWakeMs: null,
        degradeReasons: layout.degradeReasons,
        completedScenes: this.completedScenes,
        runCycles: this.lastRunCycles,
        brakeCount: this.lastBrakeCount,
        jumpCount: this.lastJumpCount,
        capabilities: caps,
      }
    }

    // Exploration turn lifecycle signals (Section 5.3)
    const sig = ctx.signal
    if (sig && sig.seq > this.lastHandledSignalSeq) {
      if (sig.kind === 'waiting' || sig.kind === 'suppressed') {
        if (this.activeScene && this.activeScene.anchorZone !== 'stage') {
          this.cancelActive(ctx.nowMs, true)
        }
      } else if (sig.kind === 'completed') {
        this.lastHandledSignalSeq = sig.seq
        this.readingCooldownUntilMs = ctx.nowMs + Math.max(0, sig.readingCooldownMs)
        // Brief polite head-turn only; no autonomous chase during reading cooldown
        this.parkedFacing = this.parkedFacing === 'right' ? 'left' : 'right'
      }
    }

    // Check if active scene's anchor disappeared or shifted substantially (> 24px) -> safely cancel!
    if (this.activeScene) {
      const activeAnchor = layout.anchors.find(a => a.id === this.activeScene!.anchorId)
      const anchorValid = Boolean(
        activeAnchor &&
        Math.abs(activeAnchor.floorY - this.activeScene.endY) <= 24 &&
        this.activeScene.endX >= activeAnchor.minX - 18 &&
        this.activeScene.endX <= activeAnchor.maxX + 18,
      )
      if (!anchorValid) {
        this.cancelActive(ctx.nowMs, !activeAnchor)
        this.scheduleNextChance(ctx.nowMs, false, ctx.hasDraft)
      }
    }

    // Run active scene if present
    if (this.activeScene) {
      const elapsed = Math.max(0, ctx.nowMs - this.activeScene.startTimeMs)
      const evalOut = this.activeScene.evaluate(elapsed, ctx.pkg, layout)

      if (evalOut.trailSample?.length) {
        for (const ts of evalOut.trailSample) {
          this.trails.push({
            x: ts.x,
            y: ts.y,
            tMs: ctx.nowMs,
            alpha: 0.55,
            radius: ts.radius,
            color: ts.color,
            breakBefore: ts.breakBefore,
          })
        }
      }
      this.trails = pruneTrailPoints(this.trails, ctx.nowMs, 240)

      if (typeof evalOut.runCycles === 'number') this.lastRunCycles = evalOut.runCycles
      if (typeof evalOut.brakeCount === 'number') this.lastBrakeCount = evalOut.brakeCount
      if (typeof evalOut.jumpCount === 'number') this.lastJumpCount = evalOut.jumpCount

      const actionRange = getTagRange(ctx.atlas, evalOut.action, ctx.pkg.defaultAction)
      const globalFrame = actionRange.from + evalOut.localFrame

      if (evalOut.finished) {
        const finishedPlan = this.activeScene
        const destAnchor = layout.anchors.find(a => a.id === finishedPlan.endAnchorId) ?? layout.stageAnchor
        if (destAnchor) {
          this.saveParkedPoint(destAnchor, finishedPlan.endX, finishedPlan.endFacing)
        }
        if (finishedPlan.carryOverProp) {
          this.carryOverProp = {
            ...finishedPlan.carryOverProp,
            expiresAtMs: ctx.nowMs + CARRYOVER_PROP_TTL_MS,
          }
        }
        this.recentScenes.push(finishedPlan.id)
        if (this.recentScenes.length > 6) this.recentScenes.shift()
        if (BIG_SCENES.has(finishedPlan.id)) {
          this.bigSceneTimestamps.push(ctx.nowMs)
        }
        this.completedScenes += 1
        this.activeScene = null
        this.trails = []
        this.scheduleNextChance(ctx.nowMs, false, ctx.hasDraft)
      }

      return {
        stage: evalOut.stage,
        sceneId: this.activeScene?.id ?? null,
        anchorId: evalOut.anchorId,
        anchorZone: evalOut.anchorZone,
        footX: evalOut.footX,
        footY: evalOut.footY,
        facing: evalOut.facing,
        action: evalOut.action,
        localFrame: evalOut.localFrame,
        globalFrame,
        clipRect: evalOut.clipRect,
        hiddenBehindEdge: evalOut.hiddenBehindEdge,
        props: evalOut.props,
        trails: this.trails,
        actorShadow: evalOut.actorShadow,
        hitbox: this.computeSafeHitbox(
          evalOut.footX,
          evalOut.footY,
          evalOut.clipRect,
          layout,
          evalOut.allowHitbox,
          evalOut.hiddenBehindEdge,
        ),
        needsContinuousRaf: Boolean(this.activeScene),
        nextWakeMs: this.activeScene ? null : Math.max(120, this.nextChanceAtMs - ctx.nowMs),
        degradeReasons: this.lastDegradeReasons,
        completedScenes: this.completedScenes,
        runCycles: this.lastRunCycles,
        brakeCount: this.lastBrakeCount,
        jumpCount: this.lastJumpCount,
        capabilities: caps,
      }
    }

    // No active scene: check if we are allowed to start one
    const editStable =
      this.editingReleasedAtMs === null || ctx.nowMs - this.editingReleasedAtMs >= EDIT_RECOVERY_DELAY_MS
    const signalWaiting = sig?.kind === 'waiting' || sig?.kind === 'suppressed'
    const inReadingCooldown = ctx.nowMs < this.readingCooldownUntilMs
    const canStartAutonomous = editStable && !signalWaiting && !inReadingCooldown

    if (canStartAutonomous && ctx.nowMs >= this.nextChanceAtMs) {
      const alignedStartMs =
        ctx.nowMs - this.nextChanceAtMs <= 50 ? this.nextChanceAtMs : ctx.nowMs
      const picked = this.pickNextScene({ ...ctx, nowMs: alignedStartMs }, caps)
      if (picked) {
        this.activeScene = picked
        this.trails = []
        // Evaluate immediately at current ctx.nowMs so 30/60/120Hz stay sub-pixel locked!
        return this.step(ctx)
      }
      // Re-schedule next chance cleanly
      this.scheduleNextChance(ctx.nowMs, false, ctx.hasDraft)
    }

    // Idle waiting state: only occasional organic blink + optional expired carryover prop cleanup!
    // Uses single scheduled wake-up timer (NOT continuous 60fps RAF!) so idle cost is near-zero!
    this.trails = pruneTrailPoints(this.trails, ctx.nowMs, 240)
    const parked = this.resolveParkedPoint(layout)

    let idleFrame = 0
    if (ctx.nowMs >= this.nextBlinkAtMs && ctx.nowMs < this.nextBlinkAtMs + 130) {
      idleFrame = 2
    } else if (ctx.nowMs >= this.nextBlinkAtMs + 130) {
      this.nextBlinkAtMs = ctx.nowMs + 2800 + Math.round(this.rng() * 2000)
    }

    const idleProps: RenderedProp[] = []
    if (this.carryOverProp && this.carryOverProp.expiresAtMs > ctx.nowMs) {
      const propAnchor = layout.anchors.find(a => a.id === this.carryOverProp!.anchorId)
      if (propAnchor) {
        idleProps.push({
          id: 'carryover',
          kind: this.carryOverProp.kind,
          x: this.carryOverProp.x,
          y: this.carryOverProp.y,
          floorY: this.carryOverProp.floorY,
          scale: 0.9,
          rotationRad: 0.12,
          opacity: 0.85,
          variant: 'rest',
          clipRect: propAnchor.clipRect,
        })
      } else {
        this.carryOverProp = null
      }
    } else {
      this.carryOverProp = null
    }

    // Compute exact next wakeup delay (nearest of blink start/end, nextChanceAtMs, edit recovery, reading cooldown)
    const wakeTargets: number[] = []
    if (idleFrame === 2) {
      wakeTargets.push(this.nextBlinkAtMs + 130)
    } else {
      wakeTargets.push(this.nextBlinkAtMs)
    }
    if (this.nextChanceAtMs > ctx.nowMs) wakeTargets.push(this.nextChanceAtMs)
    if (!editStable && this.editingReleasedAtMs !== null) {
      wakeTargets.push(this.editingReleasedAtMs + EDIT_RECOVERY_DELAY_MS)
    }
    if (inReadingCooldown) wakeTargets.push(this.readingCooldownUntilMs)
    if (this.carryOverProp) wakeTargets.push(this.carryOverProp.expiresAtMs)

    const earliest = wakeTargets.length > 0 ? Math.min(...wakeTargets) : ctx.nowMs + 1000
    const nextWakeMs = Math.max(40, Math.round(earliest - ctx.nowMs))

    return {
      stage: 'waiting',
      sceneId: null,
      anchorId: parked.anchor.id,
      anchorZone: parked.anchor.zone,
      footX: parked.footX,
      footY: parked.footY,
      facing: this.parkedFacing,
      action: ctx.pkg.defaultAction,
      localFrame: idleFrame,
      globalFrame: defaultRange.from + idleFrame,
      clipRect: parked.anchor.clipRect,
      hiddenBehindEdge: false,
      props: idleProps,
      trails: this.trails,
      actorShadow: null,
      hitbox: this.computeSafeHitbox(parked.footX, parked.footY, parked.anchor.clipRect, layout, true, false),
      needsContinuousRaf: this.trails.length > 0,
      nextWakeMs: this.trails.length > 0 ? null : nextWakeMs,
      degradeReasons: this.lastDegradeReasons.length > 0 ? this.lastDegradeReasons : layout.degradeReasons,
      completedScenes: this.completedScenes,
      runCycles: this.lastRunCycles,
      brakeCount: this.lastBrakeCount,
      jumpCount: this.lastJumpCount,
      capabilities: caps,
    }
  }
}
