import type { ForbiddenRect, PlaygroundLayoutSnapshot, Rect } from './playground-layout'
import type { TrailPoint } from './playground-motion'

export type PropKind = 'pouch' | 'seed' | 'sprout' | 'leaf' | 'pill'

export interface RenderedProp {
  id: string
  kind: PropKind
  x: number
  y: number
  floorY: number
  scale: number
  rotationRad: number
  opacity: number
  /** Visual sub-state: pouch('idle'|'twitch'|'bulge'), sprout('bud'|'two_leaf'|'bloom'|'retract'), etc. */
  variant: string
  /** Optional clip rect so props stay strictly out of bubbles/forbidden areas */
  clipRect?: Rect | null
}

export interface ActorGroundShadow {
  x: number
  floorY: number
  liftPx: number
  opacity: number
  widthPx: number
}

export interface EffectsFrameInput {
  layout: PlaygroundLayoutSnapshot
  props: readonly RenderedProp[]
  trails: readonly TrailPoint[]
  actorShadow: ActorGroundShadow | null
  debug?: boolean
  activeAnchorId?: string | null
  hitbox?: Rect | null
}

// Harmonized with official Maomao sprite palette (sage green robe, plum skirt, dark teal hair, periwinkle ribbon)
const PALETTE = {
  ink: '#2a222b',
  linen: '#dfd1b3',
  linenShade: '#bfa985',
  plumTie: '#7b2d47',
  plumPetal: '#d46a8e',
  plumCenter: '#f2d085',
  seedBody: '#5b3a2e',
  seedHighlight: '#9a7158',
  sageLight: '#b5d694',
  sageMain: '#6eb46c',
  tealDeep: '#2e6b57',
  pillShell: '#c7d9b7',
  pillBand: '#7b2d47',
  trailLeaf: 'rgba(134, 198, 128, 0.72)',
  trailSeed: 'rgba(186, 152, 114, 0.62)',
}

const MAX_EFFECTS_DPR = 2
const MAX_EFFECTS_BACKING_PIXELS = 1_500_000

/**
 * Computes a compact signature of the effects frame so the effects canvas is ONLY redrawn
 * when props, trails, shadows, layout, or debug overlay actually change (Section 4.2:
 * when Maomao only blinks, the effects layer stays completely untouched!).
 */
export function computeEffectsSignature(input: EffectsFrameInput): string {
  const { layout, props, trails, actorShadow, debug, activeAnchorId, hitbox } = input
  if (props.length === 0 && trails.length === 0 && !actorShadow && !debug) {
    return `empty:${layout.layoutVersion}:${layout.rootWidth}x${layout.rootHeight}`
  }
  const parts: string[] = [
    `v${layout.layoutVersion}`,
    `${layout.rootWidth}x${layout.rootHeight}`,
  ]
  for (const p of props) {
    parts.push(
      `p:${p.id}:${p.kind}:${p.variant}:${Math.round(p.x * 2)},${Math.round(p.y * 2)},${Math.round(p.rotationRad * 20)},${Math.round(p.opacity * 20)},${Math.round(p.scale * 20)}`,
    )
  }
  if (trails.length > 0) {
    const first = trails[0]
    const last = trails[trails.length - 1]
    parts.push(
      `tr:${trails.length}:${Math.round(first.x)},${Math.round(first.y)}:${Math.round(last.x)},${Math.round(last.y)}:${Math.round(last.alpha * 20)}`,
    )
  }
  if (actorShadow) {
    parts.push(
      `sh:${Math.round(actorShadow.x)},${Math.round(actorShadow.floorY)},${Math.round(actorShadow.liftPx)},${Math.round(actorShadow.opacity * 20)}`,
    )
  }
  if (debug) {
    parts.push(`dbg:${activeAnchorId ?? ''}:${hitbox ? `${Math.round(hitbox.x)},${Math.round(hitbox.y)}` : 'none'}`)
  }
  return parts.join('|')
}

/**
 * Computes effective DPR for the effects canvas respecting both the DPR <= 2 cap
 * and the ~1.5M backing pixel budget (Section 4.2).
 */
export function computeEffectsBackingSize(cssW: number, cssH: number, rawDpr: number): {
  backingW: number
  backingH: number
  effectiveDpr: number
} {
  const safeW = Math.max(1, Math.round(cssW))
  const safeH = Math.max(1, Math.round(cssH))
  let dpr = Math.max(1, Math.min(rawDpr || 1, MAX_EFFECTS_DPR))
  const area = safeW * safeH * dpr * dpr
  if (area > MAX_EFFECTS_BACKING_PIXELS) {
    dpr = Math.max(0.75, Math.sqrt(MAX_EFFECTS_BACKING_PIXELS / Math.max(1, safeW * safeH)))
  }
  return {
    backingW: Math.max(1, Math.round(safeW * dpr)),
    backingH: Math.max(1, Math.round(safeH * dpr)),
    effectiveDpr: dpr,
  }
}

/**
 * Applies an even-odd clip mask cutting out ALL forbidden zones (bubbles, prose, controls, input)
 * so effects/trails/props can NEVER paint even 1 pixel inside a message bubble or text block.
 */
function applyForbiddenCutoutClip(
  ctx: CanvasRenderingContext2D,
  visibleRect: Rect,
  forbidden: readonly ForbiddenRect[],
): void {
  ctx.beginPath()
  ctx.rect(visibleRect.x, visibleRect.y, visibleRect.w, visibleRect.h)
  for (const f of forbidden) {
    ctx.rect(f.x, f.y, f.w, f.h)
  }
  ctx.clip('evenodd')
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  floorY: number,
  radiusX: number,
  opacity: number,
): void {
  if (opacity <= 0.02 || radiusX <= 1) return
  ctx.save()
  ctx.fillStyle = `rgba(24, 20, 32, ${Math.min(0.32, opacity).toFixed(3)})`
  ctx.beginPath()
  ctx.ellipse(x, floorY - 1, radiusX, Math.max(1.8, radiusX * 0.24), 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawHerbPouch(ctx: CanvasRenderingContext2D, prop: RenderedProp): void {
  const s = prop.scale
  const bulge = prop.variant === 'bulge' ? 1.16 : 1
  const tilt = prop.variant === 'twitch' ? Math.sin(prop.rotationRad * 6) * 0.18 : prop.rotationRad

  // Ground shadow first
  drawGroundShadow(ctx, prop.x, prop.floorY, 9.5 * s * bulge, 0.24 * prop.opacity)

  ctx.save()
  ctx.globalAlpha = prop.opacity
  ctx.translate(prop.x, prop.y)
  ctx.rotate(tilt)
  ctx.scale(s * bulge, s * (prop.variant === 'bulge' ? 0.92 : 1))

  // Pouch body (rounded linen sachet, ~18px visual diameter)
  ctx.fillStyle = PALETTE.linen
  ctx.strokeStyle = PALETTE.ink
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(-4, -9)
  ctx.bezierCurveTo(-9.5, -5, -10.5, 4, -6.5, 7.5)
  ctx.quadraticCurveTo(0, 9.5, 6.5, 7.5)
  ctx.bezierCurveTo(10.5, 4, 9.5, -5, 4, -9)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Subtle lower shade
  ctx.fillStyle = PALETTE.linenShade
  ctx.beginPath()
  ctx.ellipse(0, 4.5, 6.2, 2.5, 0, 0, Math.PI)
  ctx.fill()

  // Ruffled top opening
  ctx.fillStyle = PALETTE.linen
  ctx.beginPath()
  ctx.moveTo(-4, -9)
  ctx.lineTo(-5.8, -13)
  ctx.lineTo(-1.5, -11.5)
  ctx.lineTo(1.5, -13.2)
  ctx.lineTo(5.6, -12.6)
  ctx.lineTo(4, -9)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Plum drawstring tie (matching Maomao's skirt)
  ctx.strokeStyle = PALETTE.plumTie
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.moveTo(-4.8, -8.5)
  ctx.quadraticCurveTo(0, -7.2, 4.8, -8.5)
  ctx.stroke()

  // Tiny leaf emblem on pouch
  ctx.fillStyle = PALETTE.sageMain
  ctx.beginPath()
  ctx.ellipse(0, 0.5, 2.2, 3.6, 0.35, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

function drawHerbSeed(ctx: CanvasRenderingContext2D, prop: RenderedProp): void {
  const s = prop.scale
  const lift = Math.max(0, prop.floorY - prop.y - 5)
  const shadowScale = Math.max(0.45, 1 - lift / 50)
  drawGroundShadow(ctx, prop.x, prop.floorY, 5.2 * s * shadowScale, 0.22 * shadowScale * prop.opacity)

  ctx.save()
  ctx.globalAlpha = prop.opacity
  ctx.translate(prop.x, prop.y)
  ctx.rotate(prop.rotationRad)
  ctx.scale(s, s)

  // Plump oval herb seed (~11px)
  ctx.fillStyle = PALETTE.seedBody
  ctx.strokeStyle = PALETTE.ink
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.ellipse(0, 0, 5.4, 4.2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  // Subtle sage stripe & specular dot so rolling rotation is clearly visible!
  ctx.strokeStyle = PALETTE.sageLight
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.arc(0.4, 0, 2.7, -0.7, 0.9)
  ctx.stroke()

  ctx.fillStyle = PALETTE.seedHighlight
  ctx.beginPath()
  ctx.arc(-1.8, -1.4, 1.2, 0, Math.PI * 2)
  ctx.fill()

  ctx.restore()
}

function drawSprout(ctx: CanvasRenderingContext2D, prop: RenderedProp): void {
  const s = prop.scale
  drawGroundShadow(ctx, prop.x, prop.floorY, 6 * s, 0.2 * prop.opacity)

  ctx.save()
  ctx.globalAlpha = prop.opacity
  ctx.translate(prop.x, prop.y)
  ctx.rotate(prop.rotationRad)
  ctx.scale(s, s)

  const stage = prop.variant
  // Base seed hull
  ctx.fillStyle = PALETTE.seedBody
  ctx.strokeStyle = PALETTE.ink
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.ellipse(0, 0, 4.8, 3.2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  if (stage === 'retract') {
    // Tiny shy nub shrinking back in
    ctx.fillStyle = PALETTE.sageMain
    ctx.beginPath()
    ctx.arc(0, -3.5, 2.4, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.restore()
    return
  }

  // Stem
  const stemH = stage === 'bud' ? 8 : stage === 'two_leaf' ? 13 : 16
  ctx.strokeStyle = PALETTE.tealDeep
  ctx.lineWidth = 1.7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(0, -2)
  ctx.quadraticCurveTo(1.2, -stemH * 0.55, 0, -stemH)
  ctx.stroke()

  // First leaf (bud & beyond)
  ctx.fillStyle = PALETTE.sageMain
  ctx.strokeStyle = PALETTE.ink
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.ellipse(-4.2, -stemH + 1.5, 4.4, 2.5, -0.45, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  if (stage === 'two_leaf' || stage === 'bloom') {
    // Second leaf
    ctx.fillStyle = PALETTE.sageLight
    ctx.beginPath()
    ctx.ellipse(4.4, -stemH + 2.5, 4.6, 2.6, 0.45, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }

  if (stage === 'bloom') {
    // Tiny 5-petal plum-pink herb blossom at tip
    const by = -stemH - 2.2
    ctx.fillStyle = PALETTE.plumPetal
    for (let i = 0; i < 5; i++) {
      const ang = (i * Math.PI * 2) / 5 - Math.PI / 2
      ctx.beginPath()
      ctx.arc(Math.cos(ang) * 2.8, by + Math.sin(ang) * 2.8, 2.1, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = PALETTE.ink
    ctx.lineWidth = 0.85
    ctx.beginPath()
    ctx.arc(0, by, 4.2, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = PALETTE.plumCenter
    ctx.beginPath()
    ctx.arc(0, by, 1.7, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

function drawHerbLeaf(ctx: CanvasRenderingContext2D, prop: RenderedProp): void {
  const s = prop.scale
  ctx.save()
  ctx.globalAlpha = prop.opacity
  ctx.translate(prop.x, prop.y)
  ctx.rotate(prop.rotationRad)
  ctx.scale(s, s)

  // Teardrop sage herb leaf (~16px)
  ctx.fillStyle = PALETTE.sageMain
  ctx.strokeStyle = PALETTE.ink
  ctx.lineWidth = 1.25
  ctx.beginPath()
  ctx.moveTo(-7.5, 0)
  ctx.quadraticCurveTo(-1.5, -5.8, 7.5, 0)
  ctx.quadraticCurveTo(-1.5, 5.8, -7.5, 0)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Central vein
  ctx.strokeStyle = PALETTE.sageLight
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(-5.5, 0)
  ctx.lineTo(5.2, 0)
  ctx.stroke()

  ctx.restore()
}

function drawHerbPill(ctx: CanvasRenderingContext2D, prop: RenderedProp): void {
  const s = prop.scale
  drawGroundShadow(ctx, prop.x, prop.floorY, 5.5 * s, 0.22 * prop.opacity)

  ctx.save()
  ctx.globalAlpha = prop.opacity
  ctx.translate(prop.x, prop.y)
  ctx.rotate(prop.rotationRad)
  ctx.scale(s, s)

  ctx.fillStyle = PALETTE.pillShell
  ctx.strokeStyle = PALETTE.ink
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.arc(0, 0, 5.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()

  ctx.strokeStyle = PALETTE.pillBand
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(-4.5, 0)
  ctx.lineTo(4.5, 0)
  ctx.stroke()

  ctx.restore()
}

function drawTrails(ctx: CanvasRenderingContext2D, trails: readonly TrailPoint[]): void {
  if (trails.length < 2) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let i = 1; i < trails.length; i++) {
    const prev = trails[i - 1]
    const curr = trails[i]
    if (curr.breakBefore) continue
    const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y)
    // Never bridge across large teleport/occlusion gaps
    if (dist > 48) continue
    ctx.strokeStyle = curr.color === 'leaf' ? PALETTE.trailLeaf : PALETTE.trailSeed
    ctx.globalAlpha = Math.max(0, Math.min(1, curr.alpha))
    ctx.lineWidth = Math.max(1, curr.radius * 1.4)
    ctx.beginPath()
    ctx.moveTo(prev.x, prev.y)
    ctx.lineTo(curr.x, curr.y)
    ctx.stroke()
  }
  ctx.restore()
}

function drawDebugOverlay(
  ctx: CanvasRenderingContext2D,
  layout: PlaygroundLayoutSnapshot,
  activeAnchorId?: string | null,
  hitbox?: Rect | null,
): void {
  ctx.save()
  ctx.lineWidth = 1
  // Forbidden rects in soft red
  ctx.strokeStyle = 'rgba(255, 92, 122, 0.55)'
  ctx.fillStyle = 'rgba(255, 92, 122, 0.08)'
  for (const f of layout.forbidden) {
    ctx.fillRect(f.x, f.y, f.w, f.h)
    ctx.strokeRect(f.x, f.y, f.w, f.h)
  }
  // Anchors in green/cyan
  for (const a of layout.anchors) {
    const isActive = a.id === activeAnchorId
    ctx.strokeStyle = a.zone === 'bubble' ? 'rgba(92, 224, 198, 0.85)' : a.zone === 'corridor' ? 'rgba(255, 210, 96, 0.85)' : 'rgba(126, 200, 255, 0.85)'
    ctx.lineWidth = isActive ? 2 : 1
    ctx.strokeRect(a.clipRect.x, a.clipRect.y, a.clipRect.w, a.clipRect.h)
    ctx.beginPath()
    ctx.moveTo(a.minX, a.floorY)
    ctx.lineTo(a.maxX, a.floorY)
    ctx.stroke()
  }
  if (hitbox) {
    ctx.strokeStyle = 'rgba(255, 174, 66, 0.9)'
    ctx.setLineDash([3, 3])
    ctx.strokeRect(hitbox.x, hitbox.y, hitbox.w, hitbox.h)
  }
  ctx.restore()
}

/**
 * Renders the scene effects layer onto its dedicated transparent Canvas.
 * Strictly clips out all forbidden rectangles (including message bubbles and prose).
 */
export function renderPlaygroundEffects(
  canvas: HTMLCanvasElement,
  input: EffectsFrameInput,
  rawDpr = 1,
): boolean {
  const { layout, props, trails, actorShadow, debug, activeAnchorId, hitbox } = input
  const ctx = canvas.getContext('2d')
  if (!ctx) return false

  const cssW = Math.max(1, layout.rootWidth)
  const cssH = Math.max(1, layout.rootHeight)
  const { backingW, backingH, effectiveDpr } = computeEffectsBackingSize(cssW, cssH, rawDpr)

  if (canvas.width !== backingW || canvas.height !== backingH) {
    canvas.width = backingW
    canvas.height = backingH
  }
  if (canvas.style.width !== `${cssW}px`) canvas.style.width = `${cssW}px`
  if (canvas.style.height !== `${cssH}px`) canvas.style.height = `${cssH}px`

  ctx.setTransform(effectiveDpr, 0, 0, effectiveDpr, 0, 0)
  ctx.clearRect(0, 0, cssW, cssH)

  if (props.length === 0 && trails.length === 0 && !actorShadow && !debug) {
    return true
  }

  ctx.save()
  applyForbiddenCutoutClip(ctx, layout.visibleRect, layout.forbidden)

  // 1. Actor ground shadow (for jumps/runs)
  if (actorShadow && actorShadow.opacity > 0.02) {
    const scale = Math.max(0.45, 1 - Math.max(0, actorShadow.liftPx) / 90)
    drawGroundShadow(ctx, actorShadow.x, actorShadow.floorY, actorShadow.widthPx * 0.34 * scale, actorShadow.opacity * scale)
  }

  // 2. Short fading motion trails
  drawTrails(ctx, trails)

  // 3. Props (respecting optional per-prop clipRect)
  for (const prop of props) {
    if (prop.opacity <= 0.01) continue
    ctx.save()
    if (prop.clipRect) {
      ctx.beginPath()
      ctx.rect(prop.clipRect.x, prop.clipRect.y, prop.clipRect.w, prop.clipRect.h)
      ctx.clip()
    }
    switch (prop.kind) {
      case 'pouch':
        drawHerbPouch(ctx, prop)
        break
      case 'seed':
        drawHerbSeed(ctx, prop)
        break
      case 'sprout':
        drawSprout(ctx, prop)
        break
      case 'leaf':
        drawHerbLeaf(ctx, prop)
        break
      case 'pill':
        drawHerbPill(ctx, prop)
        break
    }
    ctx.restore()
  }

  ctx.restore()

  // Optional loopback-only debug overlay (drawn outside cutout so forbidden boxes are visible)
  if (debug) {
    drawDebugOverlay(ctx, layout, activeAnchorId, hitbox)
  }

  return true
}

export function clearEffectsCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }
}
