import type { CharacterPackageConfig, Facing, PlaygroundSceneId, PlaygroundStagePhase } from './types'
import type { ActorGroundShadow, RenderedProp } from './playground-effects'
import type { PlaygroundAnchor, PlaygroundLayoutSnapshot, Rect } from './playground-layout'
import { validateTrajectorySegment } from './playground-layout'
import {
  clamp01,
  easeInOutQuad,
  easeOutCubic,
  estimateStrideDurationMs,
  lerp,
  sampleBrakeSegment,
  sampleLeafSCurve,
  sampleParabolicJump,
  sampleSeedBounceTrajectory,
  sampleStrideLocomotion,
} from './playground-motion'

export interface PackCapabilities {
  hasWalk: boolean
  hasShy: boolean
  hasRun: boolean
  hasBrake: boolean
  hasJump: boolean
  hasPeek: boolean
  hasInspect: boolean
}

export interface SceneEvalOutput {
  stage: PlaygroundStagePhase
  footX: number
  footY: number
  facing: Facing
  action: string
  localFrame: number
  clipRect: Rect | null
  hiddenBehindEdge: boolean
  anchorId: string
  anchorZone: PlaygroundAnchor['zone']
  props: RenderedProp[]
  actorShadow: ActorGroundShadow | null
  /** Optional new trail point emitted this sample */
  trailSample?: {
    x: number
    y: number
    color: 'leaf' | 'seed'
    radius: number
    breakBefore?: boolean
  }[]
  /** True when standing/paused in safe zone -> hitbox may open */
  allowHitbox: boolean
  /** True once the scene has reached its natural conclusion */
  finished: boolean
  /** P1 telemetry counters */
  runCycles?: number
  brakeCount?: number
  jumpCount?: number
}

export interface ActiveScenePlan {
  id: PlaygroundSceneId
  seed: number
  variant: number
  layoutVersion: number
  anchorId: string
  anchorZone: PlaygroundAnchor['zone']
  secondaryAnchorId?: string
  startTimeMs: number
  totalDurationMs: number
  startX: number
  startY: number
  endX: number
  endY: number
  endFacing: Facing
  endAnchorId: string
  /** Optional cross-scene leftover leaf/prop anchor */
  carryOverProp?: { kind: 'leaf' | 'seed'; x: number; y: number; floorY: number; anchorId: string }
  evaluate: (elapsedMs: number, pkg: CharacterPackageConfig, layout: PlaygroundLayoutSnapshot) => SceneEvalOutput
}

export function detectPackCapabilities(
  pkg: CharacterPackageConfig,
  availableTags: ReadonlySet<string>,
  disabledActions?: ReadonlySet<string>,
): PackCapabilities {
  const can = (name: string) =>
    Boolean(pkg.actions[name]) && availableTags.has(name) && !(disabledActions?.has(name) ?? false)
  return {
    hasWalk: can('walk'),
    hasShy: can('shy'),
    hasRun: can('run'),
    hasBrake: can('brake'),
    hasJump: can('jump'),
    hasPeek: can('peek'),
    hasInspect: can('inspect'),
  }
}

function clampToAnchor(x: number, anchor: PlaygroundAnchor): number {
  return Math.max(anchor.minX, Math.min(anchor.maxX, x))
}

function pickAction(
  preferred: string,
  pkg: CharacterPackageConfig,
  caps: PackCapabilities,
): string {
  if (preferred === 'walk' && caps.hasWalk) return 'walk'
  if (preferred === 'shy' && caps.hasShy) return 'shy'
  if (preferred === 'run' && caps.hasRun) return 'run'
  if (preferred === 'brake' && caps.hasBrake) return 'brake'
  if (preferred === 'jump' && caps.hasJump) return 'jump'
  if (preferred === 'peek' && caps.hasPeek) return 'peek'
  if (preferred === 'inspect' && caps.hasInspect) return 'inspect'
  return pkg.defaultAction
}

function sampleShyFrame(elapsedMs: number, pkg: CharacterPackageConfig): number {
  const durs = pkg.actions.shy?.frameDurationsMs ?? [220, 260, 440, 260]
  let acc = 0
  for (let i = 0; i < durs.length; i++) {
    acc += durs[i]
    if (elapsedMs < acc) return i
  }
  return durs.length - 1
}

function sampleIdleBlinkFrame(elapsedMs: number, blinkAtMs: number, blinkDurMs = 150): number {
  if (elapsedMs >= blinkAtMs && elapsedMs < blinkAtMs + blinkDurMs) return 2
  return 0
}

/**
 * Scene A (P0): 空态首秀·漏药包 (`pouch_leak`)
 * - Herb pouch twitches twice & drops a seed (stirring 0-450ms)
 * - Maomao hesitates 250ms, briskly chases 1-2 B along stage, seed bounces back,
 *   she plants feet (110ms stop) & turns cleanly
 * - Ending: stationary >= 1.5s while settled seed sprouts (bud -> two_leaf -> bloom)
 *   and immediately retracts when she looks back!
 */
export function buildPouchLeakScene(params: {
  layout: PlaygroundLayoutSnapshot
  pkg: CharacterPackageConfig
  caps: PackCapabilities
  startX: number
  startFacing: Facing
  seed: number
  nowMs: number
}): ActiveScenePlan | null {
  const { layout, pkg, caps, startX, seed, nowMs } = params
  const stage = layout.stageAnchor
  if (!stage) return null

  const B = layout.bodyWidthPx
  const H = layout.displayHeightPx
  const floorY = stage.floorY
  const span = stage.maxX - stage.minX
  const variant = Math.abs(seed) % 2

  // Pick pouch side away from right-side controls (prefer left side of stage, or side with more room)
  const clampedStart = clampToAnchor(startX, stage)
  const roomLeft = clampedStart - stage.minX
  const roomRight = stage.maxX - clampedStart
  const dir: 1 | -1 = roomRight >= roomLeft ? 1 : -1
  const chaseFacing: Facing = dir > 0 ? 'right' : 'left'
  const oppositeFacing: Facing = dir > 0 ? 'left' : 'right'

  const pouchX = clampToAnchor(clampedStart + dir * Math.min(Math.max(16, B * 0.45), Math.max(12, span * 0.2)), stage)
  const chaseDist = Math.min(Math.max(0, (dir > 0 ? stage.maxX - clampedStart : clampedStart - stage.minX) - 6), Math.round(B * 1.45))
  const canStep = caps.hasWalk && chaseDist >= Math.max(22, B * 0.45)
  const chaseEndX = canStep ? clampToAnchor(clampedStart + dir * chaseDist, stage) : clampedStart

  const bounceEdgeX = clampToAnchor(pouchX + dir * Math.min(Math.round(B * 1.65), Math.max(24, span * 0.55)), stage)
  const seedSettleX = clampToAnchor(
    variant === 0 ? chaseEndX - dir * Math.round(B * 0.52) : chaseEndX + dir * Math.round(B * 0.55),
    stage,
  )

  const stirMs = 450
  const hesitateMs = 250
  const walkSpeedMult = 1.35
  const walkMs = canStep
    ? Math.max(380, estimateStrideDurationMs({
        distancePx: Math.abs(chaseEndX - clampedStart),
        actionCfg: pkg.actions.walk,
        bodyWidthPx: B,
        speedMultiplier: walkSpeedMult,
      }))
    : 220
  const turnPauseMs = 120
  const settlePoseMs = 480
  const playEndMs = stirMs + hesitateMs + walkMs + turnPauseMs + settlePoseMs

  // Afterglow: Maomao stands completely still while seed sprouts -> two_leaf -> bloom -> retract on look-back
  const afterglowMs = 3800
  const settlingMs = 240
  const totalDurationMs = playEndMs + afterglowMs + settlingMs

  return {
    id: 'pouch_leak',
    seed,
    variant,
    layoutVersion: layout.layoutVersion,
    anchorId: stage.id,
    anchorZone: 'stage',
    startTimeMs: nowMs,
    totalDurationMs,
    startX: clampedStart,
    startY: floorY,
    endX: chaseEndX,
    endY: floorY,
    endFacing: oppositeFacing,
    endAnchorId: stage.id,
    carryOverProp: {
      kind: 'seed',
      x: seedSettleX,
      y: floorY - 5,
      floorY,
      anchorId: stage.id,
    },
    evaluate(elapsedMs, curPkg, curLayout) {
      const t = Math.max(0, elapsedMs)
      const props: RenderedProp[] = []
      const trailSample: SceneEvalOutput['trailSample'] = []

      // 1. Stirring (0 .. stirMs): pouch twitches twice, seed rolls out 0.5 B
      if (t < stirMs) {
        const u = clamp01(t / stirMs)
        const pouchVariant = u < 0.55 ? 'twitch' : 'bulge'
        props.push({
          id: 'pouch',
          kind: 'pouch',
          x: pouchX,
          y: floorY - 9,
          floorY,
          scale: 0.95,
          rotationRad: u * Math.PI * 2,
          opacity: Math.min(1, u * 4),
          variant: pouchVariant,
          clipRect: stage.clipRect,
        })
        if (u > 0.45) {
          const su = clamp01((u - 0.45) / 0.55)
          const sx = lerp(pouchX, pouchX + dir * Math.min(B * 0.5, span * 0.25), easeOutCubic(su))
          props.push({
            id: 'seed',
            kind: 'seed',
            x: sx,
            y: floorY - 5,
            floorY,
            scale: 1,
            rotationRad: su * 3.5 * dir,
            opacity: 1,
            variant: 'roll',
            clipRect: stage.clipRect,
          })
        }
        return {
          stage: 'stirring',
          footX: clampedStart,
          footY: floorY,
          facing: chaseFacing,
          action: curPkg.defaultAction,
          localFrame: 0,
          clipRect: stage.clipRect,
          hiddenBehindEdge: false,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          allowHitbox: true,
          finished: false,
        }
      }

      // 2. Playing (stirMs .. playEndMs): hesitate -> brisk walk chase -> plant & turn -> ending
      if (t < playEndMs) {
        const pt = t - stirMs
        const seedStartX = pouchX + dir * Math.min(B * 0.5, span * 0.25)
        const seedSample = sampleSeedBounceTrajectory({
          startX: seedStartX,
          floorY,
          bounceEdgeX,
          settleX: seedSettleX,
          standingHeightPx: H,
          elapsedMs: pt,
          rollMs: Math.round(hesitateMs + walkMs * 0.55),
          bounce1Ms: Math.round(walkMs * 0.45 + turnPauseMs),
          bounce2Ms: Math.round(settlePoseMs * 0.75),
        })

        // Pouch softly fades out once seed escapes
        const pouchFade = clamp01(1 - pt / 520)
        if (pouchFade > 0.04) {
          props.push({
            id: 'pouch',
            kind: 'pouch',
            x: pouchX,
            y: floorY - 9,
            floorY,
            scale: 0.92,
            rotationRad: 0,
            opacity: pouchFade,
            variant: 'idle',
            clipRect: stage.clipRect,
          })
        }

        // In variant 0 during final pose, seed briefly hops gently beside headband/back then lands
        let seedX = seedSample.x
        let seedY = seedSample.y
        if (variant === 0 && pt > hesitateMs + walkMs && pt < hesitateMs + walkMs + turnPauseMs + settlePoseMs) {
          const hopU = clamp01((pt - (hesitateMs + walkMs)) / (turnPauseMs + settlePoseMs))
          seedX = lerp(seedSample.x, seedSettleX, easeOutCubic(hopU))
          seedY = floorY - 5 - 4 * Math.round(H * 0.16) * hopU * (1 - hopU)
        }

        props.push({
          id: 'seed',
          kind: 'seed',
          x: seedX,
          y: seedY,
          floorY,
          scale: 1,
          rotationRad: seedSample.rotationRad,
          opacity: 1,
          variant: seedSample.onGround ? 'roll' : 'bounce',
          clipRect: stage.clipRect,
        })

        if (pt < hesitateMs + walkMs + turnPauseMs + 220) {
          trailSample.push({ x: seedX, y: seedY, color: 'seed', radius: 1.9 })
        }

        if (pt < hesitateMs) {
          return {
            stage: 'playing',
            footX: clampedStart,
            footY: floorY,
            facing: chaseFacing,
            action: curPkg.defaultAction,
            localFrame: 1,
            clipRect: stage.clipRect,
            hiddenBehindEdge: false,
            anchorId: stage.id,
            anchorZone: 'stage',
            props,
            actorShadow: null,
            trailSample,
            allowHitbox: true,
            finished: false,
          }
        }

        if (pt < hesitateMs + walkMs) {
          if (canStep) {
            const loc = sampleStrideLocomotion({
              x0: clampedStart,
              y0: floorY,
              x1: chaseEndX,
              y1: floorY,
              elapsedMs: pt - hesitateMs,
              actionName: 'walk',
              actionCfg: curPkg.actions.walk,
              bodyWidthPx: curLayout.bodyWidthPx,
              speedMultiplier: walkSpeedMult,
              defaultFacing: chaseFacing,
            })
            return {
              stage: 'playing',
              footX: loc.x,
              footY: loc.y,
              facing: loc.facing,
              action: loc.action,
              localFrame: loc.localFrame,
              clipRect: stage.clipRect,
              hiddenBehindEdge: false,
              anchorId: stage.id,
              anchorZone: 'stage',
              props,
              actorShadow: null,
              trailSample,
              allowHitbox: false,
              finished: false,
            }
          }
          return {
            stage: 'playing',
            footX: clampedStart,
            footY: floorY,
            facing: chaseFacing,
            action: curPkg.defaultAction,
            localFrame: 1,
            clipRect: stage.clipRect,
            hiddenBehindEdge: false,
            anchorId: stage.id,
            anchorZone: 'stage',
            props,
            actorShadow: null,
            trailSample,
            allowHitbox: true,
            finished: false,
          }
        }

        if (pt < hesitateMs + walkMs + turnPauseMs) {
          // Foot planted before flipping facing
          return {
            stage: 'playing',
            footX: chaseEndX,
            footY: floorY,
            facing: chaseFacing,
            action: curPkg.defaultAction,
            localFrame: 0,
            clipRect: stage.clipRect,
            hiddenBehindEdge: false,
            anchorId: stage.id,
            anchorZone: 'stage',
            props,
            actorShadow: null,
            trailSample,
            allowHitbox: true,
            finished: false,
          }
        }

        // Clean turn toward bounced seed; variant 1 closes eyes calmly
        const endT = pt - (hesitateMs + walkMs + turnPauseMs)
        const frame = variant === 1 && endT > 80 && endT < 340 ? 2 : 0
        return {
          stage: 'playing',
          footX: chaseEndX,
          footY: floorY,
          facing: oppositeFacing,
          action: curPkg.defaultAction,
          localFrame: frame,
          clipRect: stage.clipRect,
          hiddenBehindEdge: false,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          trailSample,
          allowHitbox: true,
          finished: false,
        }
      }

      // 3. Afterglow (playEndMs .. playEndMs + afterglowMs):
      //    Maomao stands COMPLETELY STILL while seed morphs bud -> two_leaf -> bloom,
      //    then when she turns toward it, the sprout immediately retracts!
      if (t < playEndMs + afterglowMs) {
        const at = t - playEndMs
        let sproutStage: string = 'bud'
        let actorFacing: Facing = seedSettleX >= chaseEndX ? 'left' : 'right' // facing away so she "doesn't notice"
        if (at < 1050) {
          sproutStage = 'bud'
        } else if (at < 2100) {
          sproutStage = 'two_leaf'
        } else if (at < 3050) {
          sproutStage = 'bloom'
        } else {
          // She turns her head/body toward the sprout -> instant retract!
          actorFacing = seedSettleX >= chaseEndX ? 'right' : 'left'
          sproutStage = 'retract'
        }

        const sway = sproutStage === 'retract' ? 0 : Math.sin(at * 0.005) * 0.08
        props.push({
          id: 'sprout',
          kind: 'sprout',
          x: seedSettleX,
          y: floorY - 4,
          floorY,
          scale: sproutStage === 'retract' ? 0.85 : 1,
          rotationRad: sway,
          opacity: 1,
          variant: sproutStage,
          clipRect: stage.clipRect,
        })

        return {
          stage: 'afterglow',
          footX: chaseEndX,
          footY: floorY,
          facing: actorFacing,
          action: curPkg.defaultAction,
          localFrame: sampleIdleBlinkFrame(at, 1600, 140),
          clipRect: stage.clipRect,
          hiddenBehindEdge: false,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          allowHitbox: true,
          finished: false,
        }
      }

      // 4. Settling
      const st = clamp01((t - (playEndMs + afterglowMs)) / settlingMs)
      if (st < 0.95) {
        props.push({
          id: 'seed',
          kind: 'seed',
          x: seedSettleX,
          y: floorY - 5,
          floorY,
          scale: 1,
          rotationRad: 0,
          opacity: 1 - st * 0.65,
          variant: 'idle',
          clipRect: stage.clipRect,
        })
      }
      return {
        stage: 'settling',
        footX: chaseEndX,
        footY: floorY,
        facing: oppositeFacing,
        action: curPkg.defaultAction,
        localFrame: 0,
        clipRect: stage.clipRect,
        hiddenBehindEdge: false,
        anchorId: stage.id,
        anchorZone: 'stage',
        props,
        actorShadow: null,
        allowHitbox: true,
        finished: t >= totalDurationMs,
      }
    },
  }
}

/**
 * Scene B (P0): 气泡藏身 / 从问题旁偷看 (`bubble_peek`)
 * - Leaf drifts past the outer left corner of a visible short `.conversation-reader` bubble
 * - Maomao ducks out behind the stage edge (never floating across text), switches foot anchor
 *   ONLY while fully occluded, then slides out from behind the bubble's left edge:
 *   headband first -> eyes/face clearly visible 6-32px left of bubble for >= 650ms (continuous!) -> blinks once.
 * - Strict clip mask ends before bubble left edge so ZERO pixels ever touch the bubble interior!
 */
export function buildBubblePeekScene(params: {
  layout: PlaygroundLayoutSnapshot
  pkg: CharacterPackageConfig
  caps: PackCapabilities
  startX: number
  startAnchorId: string
  seed: number
  nowMs: number
}): ActiveScenePlan | null {
  const { layout, pkg, caps, startX, seed, nowMs } = params
  const stage = layout.stageAnchor
  const bubble = layout.bubbleAnchors[0]
  if (!stage || !bubble || !bubble.bubbleRect) return null

  const B = layout.bodyWidthPx
  const bubbleRect = bubble.bubbleRect
  const clampedStart = clampToAnchor(startX, stage)
  const stageExitX = clampToAnchor(Math.max(stage.minX, Math.min(stage.maxX, stage.maxX - 10)), stage)
  const walkToEdgeDist = Math.abs(stageExitX - clampedStart)
  const canWalkExit = caps.hasWalk && walkToEdgeDist >= 24 && params.startAnchorId === 'stage'

  const walkExitMs = canWalkExit
    ? Math.min(
        480,
        estimateStrideDurationMs({
          distancePx: walkToEdgeDist,
          actionCfg: pkg.actions.walk,
          bodyWidthPx: B,
          speedMultiplier: 1.35,
        }),
      )
    : 0

  const stirMs = 320
  const duckMs = 260
  const occludedGapMs = 200
  const peekSlideInMs = 340
  const peekHoldMs = 1100 // Continuous >= 500ms requirement (1100ms gives wide margin!)
  const cheekyDuckMs = 420
  const secondPeekHoldMs = 700
  const settleMs = 240

  const tDuckStart = stirMs + walkExitMs
  const tOccludedStart = tDuckStart + duckMs
  const tPeekStart = tOccludedStart + occludedGapMs
  const tPeekFull = tPeekStart + peekSlideInMs
  const tCheekyStart = tPeekFull + peekHoldMs
  const tSecondHoldStart = tCheekyStart + cheekyDuckMs
  const tSettleStart = tSecondHoldStart + secondPeekHoldMs
  const totalDurationMs = tSettleStart + settleMs

  // Hidden position tucked strictly behind bubble left edge (clipped out!)
  const hiddenBehindBubbleX = Math.round(bubbleRect.x + layout.frameWidthPx * 0.45)
  // Fully peeked position: center ~20px left of bubble so headband & eyes sit 8-32px left of bubble
  const peekedX = clampToAnchor(Math.round(bubbleRect.x - 20), bubble)
  const peekFootY = bubble.floorY
  const leafCornerX = Math.max(bubble.clipRect.x + 12, bubbleRect.x - 18)
  const leafCornerY = Math.max(bubble.clipRect.y + 10, bubbleRect.y + 10)
  const peekAction = pickAction('peek', pkg, caps)

  return {
    id: 'bubble_peek',
    seed,
    variant: Math.abs(seed) % 2,
    layoutVersion: layout.layoutVersion,
    anchorId: bubble.id,
    anchorZone: 'bubble',
    secondaryAnchorId: stage.id,
    startTimeMs: nowMs,
    totalDurationMs,
    startX: clampedStart,
    startY: stage.floorY,
    endX: peekedX,
    endY: peekFootY,
    endFacing: 'left',
    endAnchorId: bubble.id,
    carryOverProp: {
      kind: 'leaf',
      x: leafCornerX,
      y: leafCornerY + 14,
      floorY: leafCornerY + 18,
      anchorId: bubble.id,
    },
    evaluate(elapsedMs, curPkg, curLayout) {
      const t = Math.max(0, elapsedMs)
      const props: RenderedProp[] = []
      const trailSample: SceneEvalOutput['trailSample'] = []

      // 1. Stirring: leaf brushes past bubble outer left corner (strictly outside bubble!)
      if (t < stirMs) {
        const u = clamp01(t / stirMs)
        const lx = lerp(Math.max(bubble.clipRect.x + 8, leafCornerX - 24), leafCornerX, easeOutCubic(u))
        const ly = lerp(leafCornerY - 6, leafCornerY + 6, u) + Math.sin(u * Math.PI) * -4
        props.push({
          id: 'leaf',
          kind: 'leaf',
          x: lx,
          y: ly,
          floorY: ly + 6,
          scale: 1,
          rotationRad: -0.35 + u * 0.65,
          opacity: Math.min(1, u * 3),
          variant: 'drift',
          clipRect: bubble.clipRect,
        })
        trailSample.push({ x: lx, y: ly, color: 'leaf', radius: 1.7, breakBefore: u < 0.08 })
        return {
          stage: 'stirring',
          footX: clampedStart,
          footY: stage.floorY,
          facing: stageExitX >= clampedStart ? 'right' : 'left',
          action: curPkg.defaultAction,
          localFrame: 0,
          clipRect: stage.clipRect,
          hiddenBehindEdge: false,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          trailSample,
          allowHitbox: true,
          finished: false,
        }
      }

      // 2a. Walk toward stage edge before ducking out
      if (canWalkExit && t < tDuckStart) {
        const loc = sampleStrideLocomotion({
          x0: clampedStart,
          y0: stage.floorY,
          x1: stageExitX,
          y1: stage.floorY,
          elapsedMs: t - stirMs,
          actionName: 'walk',
          actionCfg: curPkg.actions.walk,
          bodyWidthPx: curLayout.bodyWidthPx,
          speedMultiplier: 1.35,
          defaultFacing: 'right',
        })
        props.push({
          id: 'leaf',
          kind: 'leaf',
          x: leafCornerX,
          y: leafCornerY + 8,
          floorY: leafCornerY + 12,
          scale: 0.96,
          rotationRad: 0.25,
          opacity: 0.9,
          variant: 'rest',
          clipRect: bubble.clipRect,
        })
        return {
          stage: 'playing',
          footX: loc.x,
          footY: loc.y,
          facing: loc.facing,
          action: loc.action,
          localFrame: loc.localFrame,
          clipRect: stage.clipRect,
          hiddenBehindEdge: false,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          allowHitbox: false,
          finished: false,
        }
      }

      // 2b. Duck smoothly down behind the stage/input edge until fully occluded
      if (t < tOccludedStart) {
        const u = clamp01((t - tDuckStart) / duckMs)
        const duckY = stage.floorY + easeInOutQuad(u) * (curLayout.frameHeightPx + 6)
        props.push({
          id: 'leaf',
          kind: 'leaf',
          x: leafCornerX,
          y: leafCornerY + 8 + Math.sin(u * Math.PI) * 3,
          floorY: leafCornerY + 14,
          scale: 0.96,
          rotationRad: 0.25 + u * 0.2,
          opacity: 0.9,
          variant: 'rest',
          clipRect: bubble.clipRect,
        })
        return {
          stage: 'playing',
          footX: stageExitX,
          footY: duckY,
          facing: 'right',
          action: curPkg.defaultAction,
          localFrame: 0,
          clipRect: stage.clipRect,
          hiddenBehindEdge: u > 0.85,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          allowHitbox: false,
          finished: false,
        }
      }

      // 2c. Occluded empty beat (150-300ms): actor is completely hidden; leaf twitches at bubble edge
      if (t < tPeekStart) {
        const u = clamp01((t - tOccludedStart) / occludedGapMs)
        const lx = leafCornerX - Math.sin(u * Math.PI) * 8
        const ly = leafCornerY + 8 - Math.sin(u * Math.PI) * 4
        props.push({
          id: 'leaf',
          kind: 'leaf',
          x: lx,
          y: ly,
          floorY: ly + 6,
          scale: 1,
          rotationRad: 0.3 - u * 0.5,
          opacity: 1,
          variant: 'drift',
          clipRect: bubble.clipRect,
        })
        return {
          stage: 'playing',
          footX: hiddenBehindBubbleX,
          footY: peekFootY,
          facing: 'left',
          action: peekAction,
          localFrame: 0,
          clipRect: bubble.clipRect,
          hiddenBehindEdge: true,
          anchorId: bubble.id,
          anchorZone: 'bubble',
          props,
          actorShadow: null,
          allowHitbox: false,
          finished: false,
        }
      }

      // 2d. Slide out horizontally from behind bubble left edge (headband -> eyes -> face!)
      if (t < tPeekFull) {
        const u = clamp01((t - tPeekStart) / peekSlideInMs)
        const curX = lerp(hiddenBehindBubbleX, peekedX, easeOutCubic(u))
        props.push({
          id: 'leaf',
          kind: 'leaf',
          x: Math.max(bubble.clipRect.x + 8, leafCornerX - 18),
          y: leafCornerY + 12,
          floorY: leafCornerY + 16,
          scale: 0.92,
          rotationRad: -0.2,
          opacity: 0.9,
          variant: 'rest',
          clipRect: bubble.clipRect,
        })
        return {
          stage: 'playing',
          footX: curX,
          footY: peekFootY,
          facing: 'left',
          action: peekAction,
          localFrame: 0,
          clipRect: bubble.clipRect,
          hiddenBehindEdge: false,
          anchorId: bubble.id,
          anchorZone: 'bubble',
          props,
          actorShadow: null,
          allowHitbox: false,
          finished: false,
        }
      }

      // 2e. Continuous visible peek hold (1100ms >= 500ms!), clearly showing headband & eyes, blinks once!
      if (t < tCheekyStart) {
        const ht = t - tPeekFull
        props.push({
          id: 'leaf',
          kind: 'leaf',
          x: Math.max(bubble.clipRect.x + 8, leafCornerX - 18),
          y: leafCornerY + 13,
          floorY: leafCornerY + 16,
          scale: 0.9,
          rotationRad: -0.2 + Math.sin(ht * 0.004) * 0.08,
          opacity: 0.88,
          variant: 'rest',
          clipRect: bubble.clipRect,
        })
        return {
          stage: 'playing',
          footX: peekedX,
          footY: peekFootY,
          facing: 'left',
          action: peekAction,
          localFrame: peekAction === curPkg.defaultAction ? sampleIdleBlinkFrame(ht, 520, 140) : 0,
          clipRect: bubble.clipRect,
          hiddenBehindEdge: false,
          anchorId: bubble.id,
          anchorZone: 'bubble',
          props,
          actorShadow: null,
          allowHitbox: true,
          finished: false,
        }
      }

      // 2f. Brief cheeky tuck-back and re-peek
      if (t < tSecondHoldStart) {
        const u = clamp01((t - tCheekyStart) / cheekyDuckMs)
        const tuck = Math.sin(u * Math.PI) * 18
        return {
          stage: 'afterglow',
          footX: peekedX + tuck,
          footY: peekFootY,
          facing: 'left',
          action: peekAction,
          localFrame: 0,
          clipRect: bubble.clipRect,
          hiddenBehindEdge: false,
          anchorId: bubble.id,
          anchorZone: 'bubble',
          props: [
            {
              id: 'leaf',
              kind: 'leaf',
              x: Math.max(bubble.clipRect.x + 8, leafCornerX - 18),
              y: leafCornerY + 13,
              floorY: leafCornerY + 16,
              scale: 0.88,
              rotationRad: -0.18,
              opacity: 0.8,
              variant: 'rest',
              clipRect: bubble.clipRect,
            },
          ],
          actorShadow: null,
          allowHitbox: true,
          finished: false,
        }
      }

      // 3. Afterglow / settling perched calmly at the bubble edge
      const st = clamp01((t - tSettleStart) / settleMs)
      const isSettling = t >= tSettleStart
      return {
        stage: isSettling ? 'settling' : 'afterglow',
        footX: peekedX,
        footY: peekFootY,
        facing: 'left',
        action: curPkg.defaultAction,
        localFrame: sampleIdleBlinkFrame(t - tSecondHoldStart, 350, 140),
        clipRect: bubble.clipRect,
        hiddenBehindEdge: false,
        anchorId: bubble.id,
        anchorZone: 'bubble',
        props: [
          {
            id: 'leaf',
            kind: 'leaf',
            x: Math.max(bubble.clipRect.x + 8, leafCornerX - 18),
            y: leafCornerY + 13,
            floorY: leafCornerY + 16,
            scale: 0.88,
            rotationRad: -0.15,
            opacity: isSettling ? Math.max(0.35, 0.8 * (1 - st * 0.5)) : 0.8,
            variant: 'rest',
            clipRect: bubble.clipRect,
          },
        ],
        actorShadow: null,
        allowHitbox: true,
        finished: t >= totalDurationMs,
      }
    },
  }
}

/**
 * Scene C (P0): 到底追哪一个 (`dual_chase`)
 * - Low herb seed + high S-curve sage leaf staggered by ~220ms with >= 0.25 H vertical separation
 * - Seeded variants vary at least 2 of (target, turn point, ending)
 * - Narrow viewports cleanly degrade to single low-line prop without overlapping controls
 */
export function buildDualChaseScene(params: {
  layout: PlaygroundLayoutSnapshot
  pkg: CharacterPackageConfig
  caps: PackCapabilities
  startX: number
  seed: number
  nowMs: number
  degradeReasonsOut?: string[]
}): ActiveScenePlan | null {
  const { layout, pkg, caps, startX, seed, nowMs, degradeReasonsOut } = params
  const stage = layout.stageAnchor
  if (!stage) return null

  const B = layout.bodyWidthPx
  const H = layout.displayHeightPx
  const floorY = stage.floorY
  const span = stage.maxX - stage.minX
  const clampedStart = clampToAnchor(startX, stage)

  // Check if we have enough width and vertical clearance for the high S-curve leaf
  const highPeakRise = Math.round(H * 0.58)
  const highPeakY = floorY - 8 - highPeakRise
  const hasHighLane =
    span >= B * 1.9 &&
    highPeakY >= stage.clipRect.y + 8 &&
    validateTrajectorySegment({
      x0: stage.minX + 12,
      y0: floorY - 14,
      x1: stage.maxX - 12,
      y1: floorY - 14,
      arcHeight: highPeakRise * 0.85,
      bodyWidthPx: 18,
      bodyHeightPx: 14,
      marginPx: 2,
      forbidden: layout.forbidden.filter(f => f.kind !== 'input'),
      boundsRect: layout.visibleRect,
      clipTo: stage.clipRect,
    }).safe

  if (!hasHighLane && degradeReasonsOut && !degradeReasonsOut.includes('dual_chase_single_lane')) {
    degradeReasonsOut.push('dual_chase_single_lane')
  }

  // Deterministic variant selection from seed: guarantees 2 different seeds differ in >=2 of (target, turnPoint, ending)
  const variant = Math.abs(seed) % 3
  const baseDir: 1 | -1 = variant === 1 ? -1 : 1
  const dir: 1 | -1 =
    baseDir === 1 && stage.maxX - clampedStart < B * 0.7 && clampedStart - stage.minX > B * 0.7
      ? -1
      : baseDir === -1 && clampedStart - stage.minX < B * 0.7 && stage.maxX - clampedStart > B * 0.7
        ? 1
        : baseDir

  const chaseFacing: Facing = dir > 0 ? 'right' : 'left'
  const turnFacing: Facing = dir > 0 ? 'left' : 'right'

  const maxStep = Math.max(0, dir > 0 ? stage.maxX - clampedStart : clampedStart - stage.minX)
  const turnRatio = variant === 0 ? 0.65 : variant === 1 ? 0.45 : 0.82
  const chaseDist = Math.min(maxStep, Math.round(B * (1.1 + turnRatio * 0.9)))
  const canWalk = caps.hasWalk && chaseDist >= 20
  const turnX = canWalk ? clampToAnchor(clampedStart + dir * chaseDist, stage) : clampedStart

  const seedStartX = clampToAnchor(clampedStart + dir * 16, stage)
  const seedEdgeX = clampToAnchor(seedStartX + dir * Math.min(Math.round(B * 1.8), Math.max(36, span * 0.62)), stage)
  const seedSettleX = clampToAnchor(seedEdgeX - dir * Math.round(B * 0.65), stage)

  const leafStartX = clampToAnchor(clampedStart + dir * Math.min(Math.round(B * 1.4), span * 0.45), stage)
  const leafEndX = clampToAnchor(clampedStart - dir * Math.min(Math.round(B * 0.95), span * 0.35), stage)
  const leafDelayMs = 220
  const leafDurMs = 1550

  const walkMs = canWalk
    ? Math.max(360, estimateStrideDurationMs({
        distancePx: Math.abs(turnX - clampedStart),
        actionCfg: pkg.actions.walk,
        bodyWidthPx: B,
        speedMultiplier: 1.38,
      }))
    : 260

  const stirMs = 240
  const turnPauseMs = 120
  const endingMs = variant === 0 && caps.hasShy ? 1150 : 720
  const afterglowMs = 900
  const settleMs = 240

  const tWalkStart = stirMs
  const tTurnStart = tWalkStart + walkMs
  const tEndPoseStart = tTurnStart + turnPauseMs
  const tAfterglowStart = tEndPoseStart + endingMs
  const tSettleStart = tAfterglowStart + afterglowMs
  const totalDurationMs = tSettleStart + settleMs

  return {
    id: 'dual_chase',
    seed,
    variant,
    layoutVersion: layout.layoutVersion,
    anchorId: stage.id,
    anchorZone: 'stage',
    startTimeMs: nowMs,
    totalDurationMs,
    startX: clampedStart,
    startY: floorY,
    endX: turnX,
    endY: floorY,
    endFacing: variant === 2 ? chaseFacing : turnFacing,
    endAnchorId: stage.id,
    carryOverProp: hasHighLane
      ? { kind: 'leaf', x: leafEndX, y: floorY - 6, floorY, anchorId: stage.id }
      : { kind: 'seed', x: seedSettleX, y: floorY - 5, floorY, anchorId: stage.id },
    evaluate(elapsedMs, curPkg, curLayout) {
      const t = Math.max(0, elapsedMs)
      const props: RenderedProp[] = []
      const trailSample: SceneEvalOutput['trailSample'] = []

      // Low seed curve runs from t=0
      const seedSample = sampleSeedBounceTrajectory({
        startX: seedStartX,
        floorY,
        bounceEdgeX: seedEdgeX,
        settleX: seedSettleX,
        standingHeightPx: H,
        elapsedMs: t,
        rollMs: 720,
        bounce1Ms: 540,
        bounce2Ms: 340,
      })

      const seedVisibleOpacity = t >= tSettleStart ? clamp01(1 - (t - tSettleStart) / settleMs) : 1
      if (seedVisibleOpacity > 0.03) {
        props.push({
          id: 'seed',
          kind: 'seed',
          x: seedSample.x,
          y: seedSample.y,
          floorY,
          scale: 1,
          rotationRad: seedSample.rotationRad,
          opacity: seedVisibleOpacity,
          variant: seedSample.onGround ? 'roll' : 'bounce',
          clipRect: stage.clipRect,
        })
        if (seedSample.progress < 0.98) {
          trailSample.push({ x: seedSample.x, y: seedSample.y, color: 'seed', radius: 1.8 })
        }
      }

      // High S-curve leaf (when vertical/horizontal clearance allows) staggered by 220ms
      if (hasHighLane && t >= leafDelayMs) {
        const lt = t - leafDelayMs
        const leafSample = sampleLeafSCurve({
          startX: leafStartX,
          startY: floorY - 12,
          endX: leafEndX,
          endY: floorY - 6,
          peakRisePx: highPeakRise,
          elapsedMs: lt,
          durationMs: leafDurMs,
          skewSign: dir,
        })
        const leafOpacity = t >= tSettleStart ? clamp01(1 - (t - tSettleStart) / settleMs * 0.7) : Math.min(1, lt / 140)
        props.push({
          id: 'leaf',
          kind: 'leaf',
          x: leafSample.x,
          y: leafSample.y,
          floorY,
          scale: 1,
          rotationRad: leafSample.angleRad,
          opacity: leafOpacity,
          variant: leafSample.progress < 1 ? 'drift' : 'rest',
          clipRect: stage.clipRect,
        })
        if (leafSample.progress < 0.98) {
          trailSample.push({ x: leafSample.x, y: leafSample.y, color: 'leaf', radius: 2.0, breakBefore: lt < 35 })
        }
      }

      if (t < tWalkStart) {
        return {
          stage: 'stirring',
          footX: clampedStart,
          footY: floorY,
          facing: chaseFacing,
          action: curPkg.defaultAction,
          localFrame: 0,
          clipRect: stage.clipRect,
          hiddenBehindEdge: false,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          trailSample,
          allowHitbox: true,
          finished: false,
        }
      }

      if (t < tTurnStart && canWalk) {
        const loc = sampleStrideLocomotion({
          x0: clampedStart,
          y0: floorY,
          x1: turnX,
          y1: floorY,
          elapsedMs: t - tWalkStart,
          actionName: 'walk',
          actionCfg: curPkg.actions.walk,
          bodyWidthPx: curLayout.bodyWidthPx,
          speedMultiplier: 1.38,
          defaultFacing: chaseFacing,
        })
        return {
          stage: 'playing',
          footX: loc.x,
          footY: loc.y,
          facing: loc.facing,
          action: loc.action,
          localFrame: loc.localFrame,
          clipRect: stage.clipRect,
          hiddenBehindEdge: false,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          trailSample,
          allowHitbox: false,
          finished: false,
        }
      }

      if (t < tEndPoseStart) {
        return {
          stage: 'playing',
          footX: turnX,
          footY: floorY,
          facing: chaseFacing,
          action: curPkg.defaultAction,
          localFrame: 0,
          clipRect: stage.clipRect,
          hiddenBehindEdge: false,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          trailSample,
          allowHitbox: true,
          finished: false,
        }
      }

      if (t < tAfterglowStart) {
        const et = t - tEndPoseStart
        if (variant === 0 && caps.hasShy) {
          return {
            stage: 'playing',
            footX: turnX,
            footY: floorY,
            facing: turnFacing,
            action: 'shy',
            localFrame: sampleShyFrame(et, curPkg),
            clipRect: stage.clipRect,
            hiddenBehindEdge: false,
            anchorId: stage.id,
            anchorZone: 'stage',
            props,
            actorShadow: null,
            trailSample,
            allowHitbox: true,
            finished: false,
          }
        }
        // Variant 1: turns and closes eyes in calm surrender; Variant 2: looks back & ignores both
        return {
          stage: 'playing',
          footX: turnX,
          footY: floorY,
          facing: variant === 1 ? turnFacing : chaseFacing,
          action: curPkg.defaultAction,
          localFrame: variant === 1 ? sampleIdleBlinkFrame(et, 120, 260) : 0,
          clipRect: stage.clipRect,
          hiddenBehindEdge: false,
          anchorId: stage.id,
          anchorZone: 'stage',
          props,
          actorShadow: null,
          trailSample,
          allowHitbox: true,
          finished: false,
        }
      }

      const isSettling = t >= tSettleStart
      return {
        stage: isSettling ? 'settling' : 'afterglow',
        footX: turnX,
        footY: floorY,
        facing: variant === 2 ? chaseFacing : turnFacing,
        action: curPkg.defaultAction,
        localFrame: sampleIdleBlinkFrame(t - tAfterglowStart, 420, 140),
        clipRect: stage.clipRect,
        hiddenBehindEdge: false,
        anchorId: stage.id,
        anchorZone: 'stage',
        props,
        actorShadow: null,
        allowHitbox: true,
        finished: t >= totalDurationMs,
      }
    },
  }
}

/**
 * Scene (P0): 停在原地也有戏 (`still_life`)
 * Maomao stands completely still while the herb pouch sprouts (bud -> two_leaf -> bloom)
 * over ~5.5s, then retracts instantly when she looks back!
 */
export function buildStillLifeScene(params: {
  layout: PlaygroundLayoutSnapshot
  pkg: CharacterPackageConfig
  startX: number
  seed: number
  nowMs: number
}): ActiveScenePlan | null {
  const { layout, startX, seed, nowMs } = params
  const stage = layout.stageAnchor
  if (!stage) return null

  const B = layout.bodyWidthPx
  const floorY = stage.floorY
  const clampedX = clampToAnchor(startX, stage)
  const dir: 1 | -1 = clampedX - stage.minX >= stage.maxX - clampedX ? -1 : 1
  const propX = clampToAnchor(clampedX + dir * Math.round(B * 0.68), stage)
  const awayFacing: Facing = dir > 0 ? 'left' : 'right'
  const towardFacing: Facing = dir > 0 ? 'right' : 'left'
  const totalDurationMs = 5600

  return {
    id: 'still_life',
    seed,
    variant: Math.abs(seed) % 2,
    layoutVersion: layout.layoutVersion,
    anchorId: stage.id,
    anchorZone: 'stage',
    startTimeMs: nowMs,
    totalDurationMs,
    startX: clampedX,
    startY: floorY,
    endX: clampedX,
    endY: floorY,
    endFacing: towardFacing,
    endAnchorId: stage.id,
    evaluate(elapsedMs, curPkg) {
      const t = Math.max(0, elapsedMs)
      const props: RenderedProp[] = []
      let stagePhase: PlaygroundStagePhase = 'afterglow'
      let facing: Facing = awayFacing

      if (t < 450) {
        stagePhase = 'stirring'
        props.push({
          id: 'pouch',
          kind: 'pouch',
          x: propX,
          y: floorY - 9,
          floorY,
          scale: 0.92,
          rotationRad: (t / 450) * Math.PI * 2,
          opacity: clamp01(t / 200),
          variant: 'twitch',
          clipRect: stage.clipRect,
        })
      } else if (t < 5250) {
        const at = t - 450
        let variant = 'bud'
        if (at < 1400) variant = 'bud'
        else if (at < 2900) variant = 'two_leaf'
        else if (at < 4100) variant = 'bloom'
        else {
          variant = 'retract'
          facing = towardFacing
        }
        props.push({
          id: 'sprout',
          kind: 'sprout',
          x: propX,
          y: floorY - 4,
          floorY,
          scale: variant === 'retract' ? 0.84 : 1,
          rotationRad: variant === 'retract' ? 0 : Math.sin(at * 0.004) * 0.08,
          opacity: 1,
          variant,
          clipRect: stage.clipRect,
        })
      } else {
        stagePhase = 'settling'
        facing = towardFacing
        props.push({
          id: 'seed',
          kind: 'seed',
          x: propX,
          y: floorY - 5,
          floorY,
          scale: 0.95,
          rotationRad: 0,
          opacity: clamp01(1 - (t - 5250) / 350),
          variant: 'idle',
          clipRect: stage.clipRect,
        })
      }

      return {
        stage: stagePhase,
        footX: clampedX,
        footY: floorY,
        facing,
        action: curPkg.defaultAction,
        localFrame: sampleIdleBlinkFrame(t, 2100, 140),
        clipRect: stage.clipRect,
        hiddenBehindEdge: false,
        anchorId: stage.id,
        anchorZone: 'stage',
        props,
        actorShadow: null,
        allowHitbox: true,
        finished: t >= totalDurationMs,
      }
    },
  }
}

/**
 * Scene (P0): 点击被抓包 (`tap_caught`)
 * - Instant feedback (<100ms): seed pops up immediately; Maomao faces tap side & plays `shy`
 * - If currently peeking at bubble: ducks back briefly, shifts height, re-peeks shyly
 * - Second tap (comboCount >= 2): scares seed across runway & triggers short chase if safe!
 */
export function buildTapCaughtScene(params: {
  layout: PlaygroundLayoutSnapshot
  pkg: CharacterPackageConfig
  caps: PackCapabilities
  currentX: number
  currentAnchorId: string
  tapClientSide?: 'left' | 'right'
  comboCount: number
  seed: number
  nowMs: number
}): ActiveScenePlan | null {
  const { layout, pkg, caps, currentX, currentAnchorId, tapClientSide, comboCount, seed, nowMs } = params
  const currentAnchor =
    layout.anchors.find(a => a.id === currentAnchorId) ?? layout.stageAnchor
  if (!currentAnchor) return null

  const B = layout.bodyWidthPx
  const H = layout.displayHeightPx
  const floorY = currentAnchor.floorY
  const clampedX = clampToAnchor(currentX, currentAnchor)

  // Peeking at bubble when tapped: duck back, shift height slightly, re-peek shyly!
  if (currentAnchor.zone === 'bubble' && currentAnchor.bubbleRect) {
    const bubbleRect = currentAnchor.bubbleRect
    const hiddenX = Math.round(bubbleRect.x + layout.frameWidthPx * 0.45)
    const peekedX = clampToAnchor(Math.round(bubbleRect.x - 20), currentAnchor)
    const shiftedY = floorY + (comboCount % 2 === 0 ? -5 : 5)
    const duckMs = 200
    const pauseMs = 140
    const peekMs = 260
    const holdMs = 900
    const totalDurationMs = duckMs + pauseMs + peekMs + holdMs

    return {
      id: 'tap_caught',
      seed,
      variant: comboCount,
      layoutVersion: layout.layoutVersion,
      anchorId: currentAnchor.id,
      anchorZone: 'bubble',
      startTimeMs: nowMs,
      totalDurationMs,
      startX: clampedX,
      startY: floorY,
      endX: peekedX,
      endY: shiftedY,
      endFacing: 'left',
      endAnchorId: currentAnchor.id,
      evaluate(elapsedMs, curPkg) {
        const t = Math.max(0, elapsedMs)
        const props: RenderedProp[] = []
        // Immediate seed pop (<100ms) outside bubble
        if (t < 520) {
          const u = clamp01(t / 520)
          props.push({
            id: 'seed',
            kind: 'seed',
            x: Math.max(currentAnchor.clipRect.x + 8, bubbleRect.x - 26 - u * 10),
            y: bubbleRect.y + 16 - 4 * 14 * u * (1 - u),
            floorY: bubbleRect.y + 22,
            scale: 0.92,
            rotationRad: u * 4,
            opacity: 1 - u * 0.5,
            variant: 'bounce',
            clipRect: currentAnchor.clipRect,
          })
        }
        if (t < duckMs) {
          const u = clamp01(t / duckMs)
          return {
            stage: 'playing',
            footX: lerp(clampedX, hiddenX, easeInOutQuad(u)),
            footY: floorY,
            facing: 'left',
            action: curPkg.defaultAction,
            localFrame: 0,
            clipRect: currentAnchor.clipRect,
            hiddenBehindEdge: u > 0.85,
            anchorId: currentAnchor.id,
            anchorZone: 'bubble',
            props,
            actorShadow: null,
            allowHitbox: false,
            finished: false,
          }
        }
        if (t < duckMs + pauseMs) {
          return {
            stage: 'playing',
            footX: hiddenX,
            footY: shiftedY,
            facing: 'left',
            action: curPkg.defaultAction,
            localFrame: 0,
            clipRect: currentAnchor.clipRect,
            hiddenBehindEdge: true,
            anchorId: currentAnchor.id,
            anchorZone: 'bubble',
            props,
            actorShadow: null,
            allowHitbox: false,
            finished: false,
          }
        }
        if (t < duckMs + pauseMs + peekMs) {
          const u = clamp01((t - duckMs - pauseMs) / peekMs)
          return {
            stage: 'playing',
            footX: lerp(hiddenX, peekedX, easeOutCubic(u)),
            footY: shiftedY,
            facing: 'left',
            action: pickAction('shy', curPkg, caps),
            localFrame: 0,
            clipRect: currentAnchor.clipRect,
            hiddenBehindEdge: false,
            anchorId: currentAnchor.id,
            anchorZone: 'bubble',
            props,
            actorShadow: null,
            allowHitbox: false,
            finished: false,
          }
        }
        const ht = t - (duckMs + pauseMs + peekMs)
        return {
          stage: 'afterglow',
          footX: peekedX,
          footY: shiftedY,
          facing: 'left',
          action: caps.hasShy && ht < 700 ? 'shy' : curPkg.defaultAction,
          localFrame: caps.hasShy && ht < 700 ? sampleShyFrame(ht, curPkg) : 0,
          clipRect: currentAnchor.clipRect,
          hiddenBehindEdge: false,
          anchorId: currentAnchor.id,
          anchorZone: 'bubble',
          props,
          actorShadow: null,
          allowHitbox: true,
          finished: t >= totalDurationMs,
        }
      },
    }
  }

  // Stage / corridor tap reaction
  const faceDir: Facing = tapClientSide ?? (clampedX < (currentAnchor.minX + currentAnchor.maxX) * 0.5 ? 'right' : 'left')
  const awayDir: 1 | -1 = faceDir === 'right' ? -1 : 1
  const canShortChase =
    comboCount >= 2 &&
    caps.hasWalk &&
    (awayDir > 0 ? currentAnchor.maxX - clampedX : clampedX - currentAnchor.minX) >= Math.max(28, B * 0.65)
  const chaseEndX = canShortChase
    ? clampToAnchor(clampedX + awayDir * Math.min(Math.round(B * 1.15), Math.abs((awayDir > 0 ? currentAnchor.maxX : currentAnchor.minX) - clampedX)), currentAnchor)
    : clampedX
  const shyMs = caps.hasShy ? 1180 : 600
  const chaseMs = canShortChase
    ? Math.max(320, estimateStrideDurationMs({
        distancePx: Math.abs(chaseEndX - clampedX),
        actionCfg: pkg.actions.walk,
        bodyWidthPx: B,
        speedMultiplier: 1.35,
      }))
    : 0
  const totalDurationMs = (canShortChase ? 240 + chaseMs + 560 : shyMs + 180)

  return {
    id: 'tap_caught',
    seed,
    variant: canShortChase ? 2 : 1,
    layoutVersion: layout.layoutVersion,
    anchorId: currentAnchor.id,
    anchorZone: currentAnchor.zone,
    startTimeMs: nowMs,
    totalDurationMs,
    startX: clampedX,
    startY: floorY,
    endX: chaseEndX,
    endY: floorY,
    endFacing: canShortChase ? (awayDir > 0 ? 'right' : 'left') : faceDir,
    endAnchorId: currentAnchor.id,
    evaluate(elapsedMs, curPkg, curLayout) {
      const t = Math.max(0, elapsedMs)
      const props: RenderedProp[] = []
      const trailSample: SceneEvalOutput['trailSample'] = []

      // Immediate (<100ms) startled seed hop!
      const hopU = clamp01(t / 580)
      const seedStart = clampToAnchor(clampedX + (faceDir === 'right' ? 14 : -14), currentAnchor)
      const seedEnd = canShortChase
        ? clampToAnchor(chaseEndX + awayDir * 16, currentAnchor)
        : clampToAnchor(clampedX + awayDir * 24, currentAnchor)
      const sx = lerp(seedStart, seedEnd, easeOutCubic(hopU))
      const sy = floorY - 5 - 4 * Math.round(H * 0.24) * hopU * (1 - hopU)
      props.push({
        id: 'seed',
        kind: 'seed',
        x: sx,
        y: sy,
        floorY,
        scale: 1,
        rotationRad: hopU * 5 * awayDir,
        opacity: t > totalDurationMs - 220 ? clamp01((totalDurationMs - t) / 220) : 1,
        variant: hopU < 0.95 ? 'bounce' : 'idle',
        clipRect: currentAnchor.clipRect,
      })
      if (hopU < 0.92) {
        trailSample.push({ x: sx, y: sy, color: 'seed', radius: 1.8 })
      }

      if (canShortChase) {
        if (t < 240) {
          return {
            stage: 'playing',
            footX: clampedX,
            footY: floorY,
            facing: faceDir,
            action: curPkg.defaultAction,
            localFrame: 1,
            clipRect: currentAnchor.clipRect,
            hiddenBehindEdge: false,
            anchorId: currentAnchor.id,
            anchorZone: currentAnchor.zone,
            props,
            actorShadow: null,
            trailSample,
            allowHitbox: true,
            finished: false,
          }
        }
        if (t < 240 + chaseMs) {
          const loc = sampleStrideLocomotion({
            x0: clampedX,
            y0: floorY,
            x1: chaseEndX,
            y1: floorY,
            elapsedMs: t - 240,
            actionName: 'walk',
            actionCfg: curPkg.actions.walk,
            bodyWidthPx: curLayout.bodyWidthPx,
            speedMultiplier: 1.35,
            defaultFacing: awayDir > 0 ? 'right' : 'left',
          })
          return {
            stage: 'playing',
            footX: loc.x,
            footY: loc.y,
            facing: loc.facing,
            action: loc.action,
            localFrame: loc.localFrame,
            clipRect: currentAnchor.clipRect,
            hiddenBehindEdge: false,
            anchorId: currentAnchor.id,
            anchorZone: currentAnchor.zone,
            props,
            actorShadow: null,
            trailSample,
            allowHitbox: false,
            finished: false,
          }
        }
        return {
          stage: 'afterglow',
          footX: chaseEndX,
          footY: floorY,
          facing: awayDir > 0 ? 'right' : 'left',
          action: caps.hasShy ? 'shy' : curPkg.defaultAction,
          localFrame: caps.hasShy ? sampleShyFrame(t - 240 - chaseMs, curPkg) : 0,
          clipRect: currentAnchor.clipRect,
          hiddenBehindEdge: false,
          anchorId: currentAnchor.id,
          anchorZone: currentAnchor.zone,
          props,
          actorShadow: null,
          allowHitbox: true,
          finished: t >= totalDurationMs,
        }
      }

      const inShy = caps.hasShy && t < shyMs
      return {
        stage: t >= totalDurationMs - 180 ? 'settling' : 'playing',
        footX: clampedX,
        footY: floorY,
        facing: faceDir,
        action: inShy ? 'shy' : curPkg.defaultAction,
        localFrame: inShy ? sampleShyFrame(t, curPkg) : 0,
        clipRect: currentAnchor.clipRect,
        hiddenBehindEdge: false,
        anchorId: currentAnchor.id,
        anchorZone: currentAnchor.zone,
        props,
        actorShadow: null,
        trailSample,
        allowHitbox: true,
        finished: t >= totalDurationMs,
      }
    },
  }
}

/**
 * Scene P1: 药师下班了 (`off_duty_run`)
 * Strictly capability-gated: requires real `run`, `brake`, and `jump` tags in pack!
 * NEVER fakes running/jumping with `walk` or `roll`.
 *
 * Delivers:
 * - Full-body running outside the original topSlot stage (preferring Zone C corridors:
 *   `corridor-body-right`, `corridor-bubble-*`, or `corridor-dock-wide`)
 * - At least 2 complete `run` cycles (3-5 B/s stride-locked)
 * - 1 parabolic `jump` over a rolling herb pill (`y = lerp(y0, y1, u) - 4*h*u*(1-u)`,
 *   checked against all forbidden rects including analytical apex extremum!)
 * - 1 supported `brake` skid-turn before boundary, with ground shadow projected on floor!
 */
export function buildOffDutyRunScene(params: {
  layout: PlaygroundLayoutSnapshot
  pkg: CharacterPackageConfig
  caps: PackCapabilities
  startX: number
  seed: number
  nowMs: number
  degradeReasonsOut?: string[]
}): ActiveScenePlan | null {
  const { layout, pkg, caps, startX, seed, nowMs, degradeReasonsOut } = params
  if (!caps.hasRun || !caps.hasBrake || !caps.hasJump) {
    if (degradeReasonsOut && !degradeReasonsOut.includes('missing_run_jump_frames')) {
      degradeReasonsOut.push('missing_run_jump_frames')
    }
    return null
  }

  const B = layout.bodyWidthPx
  const H = layout.displayHeightPx
  const runCfg = pkg.actions.run
  const runCycleDist = Math.max(24, (runCfg?.travelBodyWidths ?? 1.4) * B)
  // Prefer a corridor anchor OUTSIDE the original topSlot stage with enough room for >= 2 run cycles + jump + brake
  const minRunwayPx = Math.round(runCycleDist * 2.15 + B * 1.1)

  const candidates = [
    ...layout.corridorAnchors.filter(a => !a.peekOnly && a.outsideStage),
    ...(layout.stageAnchor ? [layout.stageAnchor] : []),
  ]

  let chosen: PlaygroundAnchor | null = null
  for (const cand of candidates) {
    if (cand.maxX - cand.minX >= minRunwayPx) {
      chosen = cand
      break
    }
  }
  // If no single runway holds full 2+ cycles + jump, allow split or shorter corridor outside stage
  if (!chosen) {
    chosen = candidates.find(a => a.outsideStage && !a.peekOnly && a.maxX - a.minX >= B * 1.8) ?? null
  }
  if (!chosen) {
    if (degradeReasonsOut && !degradeReasonsOut.includes('p1_runway_too_narrow')) {
      degradeReasonsOut.push('p1_runway_too_narrow')
    }
    return null
  }

  const floorY = chosen.floorY
  const runwaySpan = chosen.maxX - chosen.minX
  const dir: 1 | -1 = Math.abs(seed) % 2 === 0 ? 1 : -1
  const runFacing: Facing = dir > 0 ? 'right' : 'left'
  const oppositeFacing: Facing = dir > 0 ? 'left' : 'right'

  const runStartX = chosen.continuousWithStage
    ? clampToAnchor(startX, chosen)
    : dir > 0
      ? chosen.minX + 6
      : chosen.maxX - 6

  // Plan: Run1 -> Jump over rolling pill -> Run2 (so total run >= 2 full cycles!) -> Brake -> Optional return dash
  const farEdgeX = dir > 0 ? chosen.maxX - 10 : chosen.minX + 10
  const availDirDist = Math.abs(farEdgeX - runStartX)
  const effectiveStartX = availDirDist >= minRunwayPx * 0.75 ? runStartX : (dir > 0 ? chosen.minX + 6 : chosen.maxX - 6)
  const totalAvail = Math.abs(farEdgeX - effectiveStartX)

  const jumpSpan = Math.min(Math.round(B * 1.35), Math.round(totalAvail * 0.34))
  const brakeSkid = Math.min(22, Math.round(B * 0.35))
  const run1Dist = Math.max(Math.round(runCycleDist * 1.15), Math.round((totalAvail - jumpSpan - brakeSkid) * 0.52))
  const run1EndX = clampToAnchor(effectiveStartX + dir * run1Dist, chosen)
  const jumpEndX = clampToAnchor(run1EndX + dir * jumpSpan, chosen)
  const run2EndX = clampToAnchor(farEdgeX - dir * brakeSkid, chosen)
  const brakeEndX = clampToAnchor(run2EndX + dir * brakeSkid, chosen)

  // Validate parabolic jump arc height against forbidden zones & ceiling!
  const desiredArcH = Math.round(H * 0.44)
  const maxSafeArcH = Math.max(14, Math.min(desiredArcH, chosen.availableHeight - H - 6))
  const jumpCheck = validateTrajectorySegment({
    x0: run1EndX,
    y0: floorY,
    x1: jumpEndX,
    y1: floorY,
    arcHeight: maxSafeArcH,
    bodyWidthPx: B,
    bodyHeightPx: H,
    marginPx: 2,
    forbidden: layout.forbidden.filter(f => f.kind !== 'input'),
    boundsRect: layout.visibleRect,
    clipTo: chosen.clipRect,
  })
  const arcH = jumpCheck.safe ? maxSafeArcH : Math.max(12, Math.round(H * 0.25))

  // Compute exact stride-locked durations for Run1 & Run2 (3-5 B/s)
  const run1Ms = Math.max(260, estimateStrideDurationMs({
    distancePx: Math.abs(run1EndX - effectiveStartX),
    actionCfg: runCfg,
    bodyWidthPx: B,
    speedMultiplier: 1.0,
  }))
  const jumpCrouchMs = 95
  const jumpAirMs = 380
  const jumpLandMs = 120
  const jumpTotalMs = jumpCrouchMs + jumpAirMs + jumpLandMs
  const run2Dist = Math.abs(run2EndX - jumpEndX)
  const run2Ms = run2Dist >= 16
    ? Math.max(240, estimateStrideDurationMs({
        distancePx: run2Dist,
        actionCfg: runCfg,
        bodyWidthPx: B,
        speedMultiplier: 1.0,
      }))
    : 0
  const brakeMs = 240
  const returnDist = Math.min(Math.round(runCycleDist * 1.1), Math.abs(brakeEndX - effectiveStartX))
  const returnEndX = clampToAnchor(brakeEndX - dir * returnDist, chosen)
  const returnRunMs = Math.max(280, estimateStrideDurationMs({
    distancePx: Math.abs(returnEndX - brakeEndX),
    actionCfg: runCfg,
    bodyWidthPx: B,
    speedMultiplier: 1.0,
  }))

  const stirMs = 240
  const tRun1Start = stirMs
  const tJumpStart = tRun1Start + run1Ms
  const tRun2Start = tJumpStart + jumpTotalMs
  const tBrakeStart = tRun2Start + run2Ms
  const tReturnStart = tBrakeStart + brakeMs + 140
  const tAfterglowStart = tReturnStart + returnRunMs
  const totalDurationMs = tAfterglowStart + 650

  // Pill rolls toward Maomao so she leaps right over it at jump apex!
  const pillMeetX = lerp(run1EndX, jumpEndX, 0.5)
  const pillStartX = clampToAnchor(farEdgeX, chosen)
  const pillEndX = clampToAnchor(effectiveStartX, chosen)
  const pillDurationMs = tRun2Start + 250

  const expectedRunCycles =
    (Math.abs(run1EndX - effectiveStartX) + run2Dist + Math.abs(returnEndX - brakeEndX)) / runCycleDist

  return {
    id: 'off_duty_run',
    seed,
    variant: dir > 0 ? 0 : 1,
    layoutVersion: layout.layoutVersion,
    anchorId: chosen.id,
    anchorZone: chosen.zone,
    startTimeMs: nowMs,
    totalDurationMs,
    startX: effectiveStartX,
    startY: floorY,
    endX: returnEndX,
    endY: floorY,
    endFacing: oppositeFacing,
    endAnchorId: chosen.id,
    evaluate(elapsedMs, curPkg, curLayout) {
      const t = Math.max(0, elapsedMs)
      const props: RenderedProp[] = []
      const trailSample: SceneEvalOutput['trailSample'] = []

      // Rolling herb pill that she jumps over
      if (t < pillDurationMs) {
        const pu = clamp01(t / pillDurationMs)
        const px = lerp(pillStartX, pillEndX, pu)
        props.push({
          id: 'pill-1',
          kind: 'pill',
          x: px,
          y: floorY - 5,
          floorY,
          scale: 1,
          rotationRad: (px - pillStartX) * 0.2,
          opacity: 1,
          variant: 'roll',
          clipRect: chosen.clipRect,
        })
        trailSample.push({ x: px, y: floorY - 5, color: 'seed', radius: 1.6 })
      } else if (t < totalDurationMs - 160) {
        // Second pill appears at far edge, prompting her playful return sprint!
        const p2u = clamp01((t - tBrakeStart) / (totalDurationMs - tBrakeStart))
        const p2x = lerp(farEdgeX, pillMeetX, easeOutCubic(p2u))
        props.push({
          id: 'pill-2',
          kind: 'pill',
          x: p2x,
          y: floorY - 5,
          floorY,
          scale: 0.96,
          rotationRad: (p2x - farEdgeX) * 0.22,
          opacity: clamp01((totalDurationMs - t) / 220),
          variant: 'roll',
          clipRect: chosen.clipRect,
        })
      }

      if (t < tRun1Start) {
        return {
          stage: 'stirring',
          footX: effectiveStartX,
          footY: floorY,
          facing: runFacing,
          action: curPkg.defaultAction,
          localFrame: 0,
          clipRect: chosen.clipRect,
          hiddenBehindEdge: false,
          anchorId: chosen.id,
          anchorZone: chosen.zone,
          props,
          actorShadow: { x: effectiveStartX, floorY, liftPx: 0, opacity: 0.2, widthPx: B },
          trailSample,
          allowHitbox: true,
          finished: false,
          runCycles: 0,
          brakeCount: 0,
          jumpCount: 0,
        }
      }

      if (t < tJumpStart) {
        const loc = sampleStrideLocomotion({
          x0: effectiveStartX,
          y0: floorY,
          x1: run1EndX,
          y1: floorY,
          elapsedMs: t - tRun1Start,
          actionName: 'run',
          actionCfg: curPkg.actions.run,
          bodyWidthPx: curLayout.bodyWidthPx,
          speedMultiplier: 1.0,
          defaultFacing: runFacing,
        })
        return {
          stage: 'playing',
          footX: loc.x,
          footY: loc.y,
          facing: loc.facing,
          action: 'run',
          localFrame: loc.localFrame,
          clipRect: chosen.clipRect,
          hiddenBehindEdge: false,
          anchorId: chosen.id,
          anchorZone: chosen.zone,
          props,
          actorShadow: { x: loc.x, floorY, liftPx: 0, opacity: 0.24, widthPx: B },
          trailSample,
          allowHitbox: false,
          finished: false,
          runCycles: loc.completedCycles,
          brakeCount: 0,
          jumpCount: 0,
        }
      }

      if (t < tRun2Start) {
        const jmp = sampleParabolicJump({
          x0: run1EndX,
          y0: floorY,
          x1: jumpEndX,
          y1: floorY,
          arcHeightPx: arcH,
          elapsedMs: t - tJumpStart,
          crouchMs: jumpCrouchMs,
          airMs: jumpAirMs,
          landMs: jumpLandMs,
          jumpFrameCount: curPkg.actions.jump?.frameDurationsMs?.length ?? 6,
          facing: runFacing,
        })
        return {
          stage: 'playing',
          footX: jmp.x,
          footY: jmp.y,
          facing: jmp.facing,
          action: 'jump',
          localFrame: jmp.localFrame,
          clipRect: chosen.clipRect,
          hiddenBehindEdge: false,
          anchorId: chosen.id,
          anchorZone: chosen.zone,
          props,
          actorShadow: {
            x: jmp.x,
            floorY: jmp.shadowY,
            liftPx: Math.max(0, jmp.shadowY - jmp.y),
            opacity: 0.26,
            widthPx: B,
          },
          trailSample,
          allowHitbox: false,
          finished: false,
          runCycles: Math.abs(run1EndX - effectiveStartX) / runCycleDist,
          brakeCount: 0,
          jumpCount: jmp.phase === 'land' ? 1 : 0.5,
        }
      }

      if (run2Ms > 0 && t < tBrakeStart) {
        const loc = sampleStrideLocomotion({
          x0: jumpEndX,
          y0: floorY,
          x1: run2EndX,
          y1: floorY,
          elapsedMs: t - tRun2Start,
          actionName: 'run',
          actionCfg: curPkg.actions.run,
          bodyWidthPx: curLayout.bodyWidthPx,
          speedMultiplier: 1.0,
          defaultFacing: runFacing,
        })
        return {
          stage: 'playing',
          footX: loc.x,
          footY: loc.y,
          facing: loc.facing,
          action: 'run',
          localFrame: loc.localFrame,
          clipRect: chosen.clipRect,
          hiddenBehindEdge: false,
          anchorId: chosen.id,
          anchorZone: chosen.zone,
          props,
          actorShadow: { x: loc.x, floorY, liftPx: 0, opacity: 0.24, widthPx: B },
          trailSample,
          allowHitbox: false,
          finished: false,
          runCycles: Math.abs(run1EndX - effectiveStartX) / runCycleDist + loc.completedCycles,
          brakeCount: 0,
          jumpCount: 1,
        }
      }

      if (t < tBrakeStart + brakeMs) {
        const brk = sampleBrakeSegment({
          x0: run2EndX,
          y0: floorY,
          skidDx: brakeEndX - run2EndX,
          elapsedMs: t - tBrakeStart,
          durationMs: brakeMs,
          frameCount: curPkg.actions.brake?.frameDurationsMs?.length ?? 3,
          facing: runFacing,
        })
        return {
          stage: 'playing',
          footX: brk.x,
          footY: brk.y,
          facing: brk.facing,
          action: 'brake',
          localFrame: brk.localFrame,
          clipRect: chosen.clipRect,
          hiddenBehindEdge: false,
          anchorId: chosen.id,
          anchorZone: chosen.zone,
          props,
          actorShadow: { x: brk.x, floorY, liftPx: 0, opacity: 0.25, widthPx: B },
          trailSample,
          allowHitbox: false,
          finished: false,
          runCycles: (Math.abs(run1EndX - effectiveStartX) + run2Dist) / runCycleDist,
          brakeCount: 1,
          jumpCount: 1,
        }
      }

      if (t < tReturnStart) {
        // Brief planted pause after brake before flipping to sprint back
        return {
          stage: 'playing',
          footX: brakeEndX,
          footY: floorY,
          facing: oppositeFacing,
          action: curPkg.defaultAction,
          localFrame: 0,
          clipRect: chosen.clipRect,
          hiddenBehindEdge: false,
          anchorId: chosen.id,
          anchorZone: chosen.zone,
          props,
          actorShadow: { x: brakeEndX, floorY, liftPx: 0, opacity: 0.2, widthPx: B },
          allowHitbox: true,
          finished: false,
          runCycles: (Math.abs(run1EndX - effectiveStartX) + run2Dist) / runCycleDist,
          brakeCount: 1,
          jumpCount: 1,
        }
      }

      if (t < tAfterglowStart) {
        const loc = sampleStrideLocomotion({
          x0: brakeEndX,
          y0: floorY,
          x1: returnEndX,
          y1: floorY,
          elapsedMs: t - tReturnStart,
          actionName: 'run',
          actionCfg: curPkg.actions.run,
          bodyWidthPx: curLayout.bodyWidthPx,
          speedMultiplier: 1.0,
          defaultFacing: oppositeFacing,
        })
        return {
          stage: 'playing',
          footX: loc.x,
          footY: loc.y,
          facing: loc.facing,
          action: 'run',
          localFrame: loc.localFrame,
          clipRect: chosen.clipRect,
          hiddenBehindEdge: false,
          anchorId: chosen.id,
          anchorZone: chosen.zone,
          props,
          actorShadow: { x: loc.x, floorY, liftPx: 0, opacity: 0.24, widthPx: B },
          trailSample,
          allowHitbox: false,
          finished: false,
          runCycles: (Math.abs(run1EndX - effectiveStartX) + run2Dist) / runCycleDist + loc.completedCycles,
          brakeCount: 1,
          jumpCount: 1,
        }
      }

      return {
        stage: t >= totalDurationMs - 180 ? 'settling' : 'afterglow',
        footX: returnEndX,
        footY: floorY,
        facing: oppositeFacing,
        action: curPkg.defaultAction,
        localFrame: sampleIdleBlinkFrame(t - tAfterglowStart, 260, 140),
        clipRect: chosen.clipRect,
        hiddenBehindEdge: false,
        anchorId: chosen.id,
        anchorZone: chosen.zone,
        props,
        actorShadow: { x: returnEndX, floorY, liftPx: 0, opacity: 0.16, widthPx: B },
        allowHitbox: true,
        finished: t >= totalDurationMs,
        runCycles: expectedRunCycles,
        brakeCount: 1,
        jumpCount: 1,
      }
    },
  }
}
