import type { CharacterActionConfig, Facing } from './types'
import { parabolicArcExtrema } from './playground-layout'

export interface MotionPoint {
  x: number
  y: number
}

export interface TrailPoint {
  x: number
  y: number
  tMs: number
  alpha: number
  radius: number
  color: string
  /** If true, start a new stroke segment here (never draw across occlusion/prose) */
  breakBefore?: boolean
}

export interface LocomotionSample {
  x: number
  y: number
  shadowY: number
  facing: Facing
  action: string
  localFrame: number
  progress: number
  completedCycles: number
}

export function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function easeOutCubic(t: number): number {
  const u = clamp01(t)
  return 1 - Math.pow(1 - u, 3)
}

export function easeInOutQuad(t: number): number {
  const u = clamp01(t)
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2
}

/**
 * Computes exact stride-weighted progress within a repeating locomotion cycle (`walk` or `run`)
 * from elapsed time, ensuring zero foot sliding regardless of frame rate (30/60/120Hz).
 */
export function sampleStrideLocomotion(params: {
  x0: number
  y0: number
  x1: number
  y1: number
  elapsedMs: number
  actionName: string
  actionCfg: CharacterActionConfig | undefined
  bodyWidthPx: number
  speedMultiplier?: number
  defaultFacing?: Facing
}): LocomotionSample {
  const {
    x0,
    y0,
    x1,
    y1,
    elapsedMs,
    actionName,
    actionCfg,
    bodyWidthPx,
    speedMultiplier = 1,
    defaultFacing = 'right',
  } = params

  const dx = x1 - x0
  const dy = y1 - y0
  const totalDist = Math.hypot(dx, dy)
  const facing: Facing = Math.abs(dx) > 0.5 ? (dx >= 0 ? 'right' : 'left') : defaultFacing

  const durations = actionCfg?.frameDurationsMs?.length
    ? actionCfg.frameDurationsMs
    : [100, 100, 100, 100, 100, 100, 100, 100]
  const frameCount = durations.length
  const weights =
    actionCfg?.stridePhaseWeights && actionCfg.stridePhaseWeights.length === frameCount
      ? actionCfg.stridePhaseWeights
      : durations.map(() => 1 / frameCount)

  const weightSum = weights.reduce((a, b) => a + b, 0) || 1
  const normWeights = weights.map(w => w / weightSum)
  const scaledDurations = durations.map(d => Math.max(20, d / Math.max(0.25, speedMultiplier)))
  const cycleMs = scaledDurations.reduce((a, b) => a + b, 0) || 800
  const cycleDist = Math.max(8, (actionCfg?.travelBodyWidths ?? 0.96) * bodyWidthPx)

  if (totalDist < 0.5) {
    return {
      x: x1,
      y: y1,
      shadowY: y1,
      facing,
      action: actionName,
      localFrame: 0,
      progress: 1,
      completedCycles: 0,
    }
  }

  const safeElapsed = Math.max(0, elapsedMs)
  const fullCycles = Math.floor(safeElapsed / cycleMs)
  const inCycleMs = safeElapsed - fullCycles * cycleMs

  let accMs = 0
  let accWeight = 0
  let localFrame = 0
  for (let i = 0; i < frameCount; i++) {
    const dur = scaledDurations[i]
    if (inCycleMs < accMs + dur || i === frameCount - 1) {
      localFrame = i
      const inFrameFrac = clamp01((inCycleMs - accMs) / Math.max(1, dur))
      accWeight += normWeights[i] * inFrameFrac
      break
    }
    accMs += dur
    accWeight += normWeights[i]
  }

  const traveled = (fullCycles + accWeight) * cycleDist
  const progress = clamp01(traveled / totalDist)
  const completedCycles = Math.min(traveled / cycleDist, totalDist / cycleDist)

  const x = lerp(x0, x1, progress)
  const y = lerp(y0, y1, progress)

  return {
    x,
    y,
    shadowY: y,
    facing,
    action: actionName,
    localFrame,
    progress,
    completedCycles,
  }
}

/**
 * Estimates exact duration (ms) for a stride-locked locomotion segment (`walk` or `run`)
 * so the director schedules beat endpoints cleanly without overshooting or foot sliding.
 */
export function estimateStrideDurationMs(params: {
  distancePx: number
  actionCfg: CharacterActionConfig | undefined
  bodyWidthPx: number
  speedMultiplier?: number
}): number {
  const { distancePx, actionCfg, bodyWidthPx, speedMultiplier = 1 } = params
  if (distancePx <= 0.5) return 0
  const durations = actionCfg?.frameDurationsMs?.length
    ? actionCfg.frameDurationsMs
    : [100, 100, 100, 100, 100, 100, 100, 100]
  const cycleMs = durations.reduce((a, b) => a + b, 0) / Math.max(0.25, speedMultiplier)
  const cycleDist = Math.max(8, (actionCfg?.travelBodyWidths ?? 0.96) * bodyWidthPx)
  return Math.round((distancePx / cycleDist) * cycleMs)
}

/**
 * Samples a P1 parabolic jump with crouch (anticipation), airborne arc, and landing cushion.
 * Screen Y points downward: `y(u) = lerp(y0, y1, u) - 4 * arcHeight * u * (1 - u)`.
 * Maps airborne phase cleanly onto 6-frame `jump` tag:
 *   0 = crouch, 1 = takeoff, 2 = rise, 3 = apex, 4 = fall, 5 = land.
 */
export function sampleParabolicJump(params: {
  x0: number
  y0: number
  x1: number
  y1: number
  arcHeightPx: number
  elapsedMs: number
  crouchMs?: number
  airMs?: number
  landMs?: number
  jumpFrameCount?: number
  facing?: Facing
}): LocomotionSample & { phase: 'crouch' | 'airborne' | 'land' } {
  const {
    x0,
    y0,
    x1,
    y1,
    arcHeightPx,
    elapsedMs,
    crouchMs = 100,
    airMs = 400,
    landMs = 130,
    jumpFrameCount = 6,
  } = params

  const dx = x1 - x0
  const facing: Facing = params.facing ?? (dx >= 0 ? 'right' : 'left')
  const totalMs = crouchMs + airMs + landMs
  const t = Math.max(0, Math.min(elapsedMs, totalMs))
  const clampFrame = (idx: number) => Math.max(0, Math.min(jumpFrameCount - 1, idx))

  if (t < crouchMs) {
    return {
      x: x0,
      y: y0,
      shadowY: y0,
      facing,
      action: 'jump',
      localFrame: clampFrame(0),
      progress: t / Math.max(1, totalMs),
      completedCycles: 0,
      phase: 'crouch',
    }
  }

  if (t < crouchMs + airMs) {
    const u = clamp01((t - crouchMs) / Math.max(1, airMs))
    const x = lerp(x0, x1, u)
    const groundY = lerp(y0, y1, u)
    const y = groundY - 4 * arcHeightPx * u * (1 - u)
    const ext = parabolicArcExtrema(x0, y0, x1, y1, arcHeightPx)

    let frame = 2
    if (u < 0.14) frame = 1 // takeoff
    else if (u < ext.apexU - 0.12) frame = 2 // rise
    else if (u <= ext.apexU + 0.14) frame = 3 // apex
    else frame = 4 // fall

    return {
      x,
      y,
      shadowY: groundY,
      facing,
      action: 'jump',
      localFrame: clampFrame(frame),
      progress: t / Math.max(1, totalMs),
      completedCycles: 0,
      phase: 'airborne',
    }
  }

  return {
    x: x1,
    y: y1,
    shadowY: y1,
    facing,
    action: 'jump',
    localFrame: clampFrame(5),
    progress: t / Math.max(1, totalMs),
    completedCycles: 1,
    phase: 'land',
  }
}

/**
 * Samples a P1 brake / skid-turn animation (3 frames: lean-in, skid-plant, recover)
 * with decaying forward momentum so the character plants cleanly before turning.
 */
export function sampleBrakeSegment(params: {
  x0: number
  y0: number
  skidDx: number
  elapsedMs: number
  durationMs?: number
  frameCount?: number
  facing: Facing
}): LocomotionSample {
  const { x0, y0, skidDx, elapsedMs, durationMs = 240, frameCount = 3, facing } = params
  const u = clamp01(elapsedMs / Math.max(1, durationMs))
  const eased = easeOutCubic(u)
  const localFrame = Math.min(frameCount - 1, Math.floor(u * frameCount))
  return {
    x: x0 + skidDx * eased,
    y: y0,
    shadowY: y0,
    facing,
    action: 'brake',
    localFrame,
    progress: u,
    completedCycles: u >= 1 ? 1 : 0,
  }
}

/**
 * Low rolling + double-bounce seed trajectory (Section 5.2):
 * rolls ~1.4 B along the floor, hits safe boundary, bounces back with first bounce ~0.2 H
 * and second bounce ~1/3 of first, then settles smoothly.
 */
export function sampleSeedBounceTrajectory(params: {
  startX: number
  floorY: number
  bounceEdgeX: number
  settleX: number
  standingHeightPx: number
  elapsedMs: number
  rollMs?: number
  bounce1Ms?: number
  bounce2Ms?: number
}): { x: number; y: number; rotationRad: number; onGround: boolean; progress: number } {
  const {
    startX,
    floorY,
    bounceEdgeX,
    settleX,
    standingHeightPx,
    elapsedMs,
    rollMs = 680,
    bounce1Ms = 520,
    bounce2Ms = 320,
  } = params

  const totalMs = rollMs + bounce1Ms + bounce2Ms
  const t = Math.max(0, Math.min(elapsedMs, totalMs))
  const firstBounceH = Math.round(standingHeightPx * 0.22)
  const secondBounceH = Math.max(4, Math.round(firstBounceH / 3))
  const midBounceX = lerp(bounceEdgeX, settleX, 0.72)

  if (t <= rollMs) {
    const u = clamp01(t / Math.max(1, rollMs))
    const x = lerp(startX, bounceEdgeX, easeInOutQuad(u))
    return {
      x,
      y: floorY - 5,
      rotationRad: (x - startX) * 0.16,
      onGround: true,
      progress: t / totalMs,
    }
  }

  if (t <= rollMs + bounce1Ms) {
    const u = clamp01((t - rollMs) / Math.max(1, bounce1Ms))
    const x = lerp(bounceEdgeX, midBounceX, u)
    const y = floorY - 5 - 4 * firstBounceH * u * (1 - u)
    return {
      x,
      y,
      rotationRad: (bounceEdgeX - startX) * 0.16 + (x - bounceEdgeX) * 0.22,
      onGround: u <= 0.03 || u >= 0.97,
      progress: t / totalMs,
    }
  }

  const u = clamp01((t - rollMs - bounce1Ms) / Math.max(1, bounce2Ms))
  const x = lerp(midBounceX, settleX, easeOutCubic(u))
  const y = floorY - 5 - 4 * secondBounceH * u * (1 - u)
  return {
    x,
    y,
    rotationRad: (bounceEdgeX - startX) * 0.16 + (x - bounceEdgeX) * 0.22,
    onGround: u >= 0.95,
    progress: t / totalMs,
  }
}

/**
 * High skewed S-curve leaf trajectory (Section 5.2):
 * launches 180-320ms after the seed, peaks up to ~0.7 H (guaranteeing >= 0.25 H separation
 * from low seed), and drifts to land near Maomao's vacated spot or toward a bubble edge.
 */
export function sampleLeafSCurve(params: {
  startX: number
  startY: number
  endX: number
  endY: number
  peakRisePx: number
  elapsedMs: number
  durationMs: number
  skewSign?: 1 | -1
}): { x: number; y: number; angleRad: number; progress: number } {
  const { startX, startY, endX, endY, peakRisePx, elapsedMs, durationMs, skewSign = 1 } = params
  const u = clamp01(elapsedMs / Math.max(1, durationMs))
  const spanX = endX - startX

  // Skewed cubic Bezier for readable high S-curve
  const p0x = startX
  const p0y = startY
  const p1x = startX + spanX * 0.25 + skewSign * 18
  const p1y = Math.min(startY, endY) - peakRisePx * 1.15
  const p2x = startX + spanX * 0.78 - skewSign * 14
  const p2y = Math.min(startY, endY) - peakRisePx * 0.55
  const p3x = endX
  const p3y = endY

  const inv = 1 - u
  const x =
    inv * inv * inv * p0x +
    3 * inv * inv * u * p1x +
    3 * inv * u * u * p2x +
    u * u * u * p3x
  const y =
    inv * inv * inv * p0y +
    3 * inv * inv * u * p1y +
    3 * inv * u * u * p2y +
    u * u * u * p3y

  // Tangent derivative for natural fluttering leaf tilt
  const dxdt =
    3 * inv * inv * (p1x - p0x) +
    6 * inv * u * (p2x - p1x) +
    3 * u * u * (p3x - p2x)
  const dydt =
    3 * inv * inv * (p1y - p0y) +
    6 * inv * u * (p2y - p1y) +
    3 * u * u * (p3y - p2y)

  const flutter = Math.sin(u * Math.PI * 3.5) * 0.24
  const angleRad = Math.atan2(dydt, dxdt || 1) * 0.35 + flutter

  return { x, y, angleRad, progress: u }
}

/**
 * Maintains a short (~220ms) fading trail sample list and expires completely within 300ms of stop.
 */
export function pruneTrailPoints(
  points: readonly TrailPoint[],
  nowMs: number,
  maxAgeMs = 240,
): TrailPoint[] {
  const out: TrailPoint[] = []
  for (const pt of points) {
    const age = nowMs - pt.tMs
    if (age < 0 || age > maxAgeMs) continue
    const life = clamp01(1 - age / maxAgeMs)
    out.push({
      ...pt,
      alpha: life * 0.55,
      radius: Math.max(0.8, pt.radius * (0.45 + 0.55 * life)),
    })
  }
  return out
}
