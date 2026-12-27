import { computeFrameCssSize } from './scheduler'
import type { CharacterDisplayConfig, Facing } from './types'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface ForbiddenRect extends Rect {
  kind: 'prose' | 'bubble' | 'control' | 'input' | 'header' | 'overlay'
  sourceId?: string
}

export interface PlaygroundAnchor {
  id: string
  zone: 'stage' | 'bubble' | 'corridor'
  minX: number
  maxX: number
  floorY: number
  availableHeight: number
  clipRect: Rect
  allowedFacings: readonly Facing[]
  layoutVersion: number
  /** Present on Zone B bubble anchors */
  bubbleRect?: Rect
  /** True when the anchor only fits a clipped peek (headband/eyes/face) rather than full body */
  peekOnly: boolean
  /** True when this anchor is strictly outside the original topSlot stage */
  outsideStage: boolean
  /** Optional continuous horizontal connection to stage (same floor level, clear bridge) */
  continuousWithStage?: boolean
}

export interface PlaygroundLayoutSnapshot {
  layoutVersion: number
  rootWidth: number
  rootHeight: number
  visibleRect: Rect
  stageRect: Rect
  bodyRect: Rect | null
  bodyVisibleRect: Rect | null
  inputBoxRect: Rect | null
  displayHeightPx: number
  frameWidthPx: number
  frameHeightPx: number
  bodyWidthPx: number
  footPadCss: number
  pinchZoomed: boolean
  transformFallback: boolean
  forbidden: ForbiddenRect[]
  anchors: PlaygroundAnchor[]
  stageAnchor: PlaygroundAnchor | null
  bubbleAnchors: PlaygroundAnchor[]
  corridorAnchors: PlaygroundAnchor[]
  degradeReasons: string[]
}

export interface RawLayoutGeometryInput {
  layoutVersion: number
  rootWidth: number
  rootHeight: number
  visibleRect: Rect
  stageRect: Rect
  bodyRect: Rect | null
  bodyVisibleRect: Rect | null
  inputBoxRect: Rect | null
  bubbleRects: Rect[]
  proseForbidden: Rect[]
  controlForbidden: Rect[]
  inputForbidden: Rect[]
  headerForbidden: Rect[]
  overlayForbidden: Rect[]
  display: CharacterDisplayConfig
  pinchZoomed?: boolean
  transformFallback?: boolean
}

export function rectsIntersect(a: Rect, b: Rect, eps = 0.5): boolean {
  return (
    a.x + a.w > b.x + eps &&
    a.x + eps < b.x + b.w &&
    a.y + a.h > b.y + eps &&
    a.y + eps < b.y + b.h
  )
}

export function intersectRects(a: Rect, b: Rect): Rect | null {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.w, b.x + b.w)
  const y2 = Math.min(a.y + a.h, b.y + b.h)
  if (x2 <= x1 || y2 <= y1) return null
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

export function inflateRect(r: Rect, pad: number): Rect {
  return {
    x: r.x - pad,
    y: r.y - pad,
    w: r.w + pad * 2,
    h: r.h + pad * 2,
  }
}

export function unionRects(a: Rect, b: Rect): Rect {
  const x1 = Math.min(a.x, b.x)
  const y1 = Math.min(a.y, b.y)
  const x2 = Math.max(a.x + a.w, b.x + b.w)
  const y2 = Math.max(a.y + a.h, b.y + b.h)
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/**
 * Computes the visible sprite bounding box in overlay-local coordinates
 * for an actor standing at foot-center `(footX, footY)`.
 */
export function actorBodyBoxAt(
  footX: number,
  footY: number,
  layout: Pick<PlaygroundLayoutSnapshot, 'bodyWidthPx' | 'displayHeightPx'>,
  margin = 0,
): Rect {
  const halfW = layout.bodyWidthPx * 0.5 + margin
  return {
    x: footX - halfW,
    y: footY - layout.displayHeightPx - margin,
    w: halfW * 2,
    h: layout.displayHeightPx + margin * 2,
  }
}

/**
 * Computes the full sprite frame top-left in overlay-local coordinates
 * from foot-center `(footX, footY)` per Section 4.3:
 * top-left = (footX - frameWidth/2, footY - (frameHeight - footPadCss)).
 */
export function frameTopLeftFromFoot(
  footX: number,
  footY: number,
  layout: Pick<PlaygroundLayoutSnapshot, 'frameWidthPx' | 'frameHeightPx' | 'footPadCss'>,
): { x: number; y: number } {
  return {
    x: footX - layout.frameWidthPx * 0.5,
    y: footY - (layout.frameHeightPx - layout.footPadCss),
  }
}

export function rectIntersectsForbidden(
  rect: Rect,
  forbidden: readonly ForbiddenRect[],
  options?: { ignoreKinds?: ReadonlySet<ForbiddenRect['kind']>; clipTo?: Rect | null },
): boolean {
  const effective = options?.clipTo ? intersectRects(rect, options.clipTo) : rect
  if (!effective || effective.w <= 0.5 || effective.h <= 0.5) return false
  for (const f of forbidden) {
    if (options?.ignoreKinds?.has(f.kind)) continue
    if (rectsIntersect(effective, f)) return true
  }
  return false
}

/**
 * Computes the exact bounding envelope of a parabolic jump arc:
 *   x(u) = x0 + (x1 - x0) * u
 *   y(u) = y0 + (y1 - y0) * u - 4 * arcH * u * (1 - u)
 * Screen Y points downward, so `-4 * arcH * u * (1 - u)` rises upward.
 * Checks the analytical extremum `u_apex = 0.5 + (y0 - y1) / (8 * arcH)` clamped to [0, 1].
 */
export function parabolicArcExtrema(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  arcHeight: number,
): { minX: number; maxX: number; minY: number; maxY: number; apexU: number; apexY: number } {
  const minX = Math.min(x0, x1)
  const maxX = Math.max(x0, x1)
  const maxY = Math.max(y0, y1)
  if (arcHeight <= 0) {
    return { minX, maxX, minY: Math.min(y0, y1), maxY, apexU: y0 <= y1 ? 0 : 1, apexY: Math.min(y0, y1) }
  }
  const rawU = 0.5 + (y0 - y1) / (8 * arcHeight)
  const apexU = Math.max(0, Math.min(1, rawU))
  const apexY = y0 + (y1 - y0) * apexU - 4 * arcHeight * apexU * (1 - apexU)
  const minY = Math.min(y0, y1, apexY)
  return { minX, maxX, minY, maxY, apexU, apexY }
}

/**
 * Validates an entire motion segment (linear or parabolic) against forbidden zones
 * by subdividing into conservative sub-segment envelopes including arc extrema, actor
 * silhouette, and error margin. Never lets an actor or prop tunnel across prose/controls.
 */
export function validateTrajectorySegment(params: {
  x0: number
  y0: number
  x1: number
  y1: number
  arcHeight?: number
  bodyWidthPx: number
  bodyHeightPx: number
  marginPx?: number
  forbidden: readonly ForbiddenRect[]
  boundsRect: Rect
  subdivisions?: number
  clipTo?: Rect | null
}): { safe: boolean; reason?: string; envelope: Rect } {
  const {
    x0,
    y0,
    x1,
    y1,
    arcHeight = 0,
    bodyWidthPx,
    bodyHeightPx,
    marginPx = 2,
    forbidden,
    boundsRect,
    subdivisions = 6,
    clipTo = null,
  } = params

  const ext = parabolicArcExtrema(x0, y0, x1, y1, arcHeight)
  const fullEnvelope: Rect = {
    x: ext.minX - bodyWidthPx * 0.5 - marginPx,
    y: ext.minY - bodyHeightPx - marginPx,
    w: (ext.maxX - ext.minX) + bodyWidthPx + marginPx * 2,
    h: (ext.maxY - ext.minY) + bodyHeightPx + marginPx * 2,
  }

  // Must stay within visible container bounds (unless clipped intentionally)
  const checkBounds = clipTo ? intersectRects(boundsRect, clipTo) ?? boundsRect : boundsRect
  if (
    fullEnvelope.x < checkBounds.x - 1 ||
    fullEnvelope.x + fullEnvelope.w > checkBounds.x + checkBounds.w + 1 ||
    fullEnvelope.y < checkBounds.y - 1 ||
    fullEnvelope.y + fullEnvelope.h > checkBounds.y + checkBounds.h + 1
  ) {
    return { safe: false, reason: 'trajectory_out_of_bounds', envelope: fullEnvelope }
  }

  // Subdivide along u and explicitly include apexU so curved arcs never clip corners
  const uPoints = new Set<number>([0, 1, ext.apexU])
  for (let i = 1; i < subdivisions; i++) {
    uPoints.add(i / subdivisions)
  }
  const sorted = [...uPoints].sort((a, b) => a - b)

  const samplePos = (u: number) => ({
    x: x0 + (x1 - x0) * u,
    y: y0 + (y1 - y0) * u - 4 * arcHeight * u * (1 - u),
  })

  for (let i = 0; i < sorted.length - 1; i++) {
    const uA = sorted[i]
    const uB = sorted[i + 1]
    const pA = samplePos(uA)
    const pB = samplePos(uB)
    const uMid = (uA + uB) * 0.5
    const pMid = samplePos(uMid)
    const segMinX = Math.min(pA.x, pB.x, pMid.x)
    const segMaxX = Math.max(pA.x, pB.x, pMid.x)
    const segMinY = Math.min(pA.y, pB.y, pMid.y)
    const segMaxY = Math.max(pA.y, pB.y, pMid.y)
    const segBox: Rect = {
      x: segMinX - bodyWidthPx * 0.5 - marginPx,
      y: segMinY - bodyHeightPx - marginPx,
      w: (segMaxX - segMinX) + bodyWidthPx + marginPx * 2,
      h: (segMaxY - segMinY) + bodyHeightPx + marginPx * 2,
    }
    if (rectIntersectsForbidden(segBox, forbidden, { clipTo })) {
      return { safe: false, reason: 'trajectory_hits_forbidden', envelope: fullEnvelope }
    }
  }

  return { safe: true, envelope: fullEnvelope }
}

/**
 * Finds the widest horizontal safe interval `[minX, maxX]` along a given `floorY`
 * where an actor of `(bodyWidthPx, standingHeight)` does not overlap any forbidden rect.
 */
function findSafeHorizontalRunway(params: {
  xMin: number
  xMax: number
  floorY: number
  bodyWidthPx: number
  standingHeightPx: number
  forbidden: readonly ForbiddenRect[]
  clipRect: Rect
}): { minX: number; maxX: number } | null {
  const { xMin, xMax, floorY, bodyWidthPx, standingHeightPx, forbidden, clipRect } = params
  const halfW = bodyWidthPx * 0.5
  const start = Math.max(xMin, clipRect.x + halfW + 2)
  const end = Math.min(xMax, clipRect.x + clipRect.w - halfW - 2)
  if (end < start) return null

  const actorTop = floorY - standingHeightPx
  const actorBottom = floorY
  if (actorTop < clipRect.y - 2 || actorBottom > clipRect.y + clipRect.h + 2) {
    return null
  }

  // Subtract blocked horizontal intervals from [start, end]
  const blocked: Array<[number, number]> = []
  for (const f of forbidden) {
    // Only rects that vertically overlap the actor band [actorTop, actorBottom] block this runway
    if (f.y + f.h <= actorTop + 1 || f.y >= actorBottom - 1) continue
    const bx1 = f.x - halfW
    const bx2 = f.x + f.w + halfW
    if (bx2 > start && bx1 < end) {
      blocked.push([Math.max(start, bx1), Math.min(end, bx2)])
    }
  }
  blocked.sort((a, b) => a[0] - b[0])

  const free: Array<[number, number]> = []
  let cursor = start
  for (const [b1, b2] of blocked) {
    if (b1 > cursor) free.push([cursor, b1])
    cursor = Math.max(cursor, b2)
  }
  if (cursor < end) free.push([cursor, end])

  if (free.length === 0) return null
  let best = free[0]
  for (const seg of free) {
    if (seg[1] - seg[0] > best[1] - best[0]) best = seg
  }
  return { minX: Math.round(best[0]), maxX: Math.round(best[1]) }
}

/**
 * Pure layout solver: turns raw element rectangles into versioned anchors (A/B/C),
 * safe runways, peek clip masks, and anonymous degrade reasons.
 * 100% deterministic and runnable in Node unit tests without a browser!
 */
export function buildPlaygroundLayout(input: RawLayoutGeometryInput): PlaygroundLayoutSnapshot {
  const degradeReasons: string[] = []
  const {
    layoutVersion,
    rootWidth,
    rootHeight,
    visibleRect,
    stageRect,
    bodyRect,
    bodyVisibleRect,
    inputBoxRect,
    bubbleRects,
    proseForbidden,
    controlForbidden,
    inputForbidden,
    headerForbidden,
    overlayForbidden,
    display,
    pinchZoomed = false,
    transformFallback = false,
  } = input

  // Compute target standing height within pack's [minHeightPx, maxHeightPx]
  let targetHeight = display.targetHeightPx || 84
  if (stageRect.w > 0 && stageRect.w < 340) {
    targetHeight = Math.max(display.minHeightPx, Math.min(targetHeight, 74))
  } else if (stageRect.w >= 680) {
    targetHeight = Math.min(display.maxHeightPx, Math.max(targetHeight, 90))
  }
  // If vertical clearance above stage is tight, shrink down within pack minHeightPx first (Section 4.3)
  const stageAvailH = Math.max(0, stageRect.h)
  if (stageAvailH > 0 && stageAvailH < targetHeight + 4) {
    targetHeight = Math.max(display.minHeightPx, Math.min(targetHeight, Math.floor(stageAvailH - 2)))
  }

  const { widthPx: frameWidthPx, heightPx: frameHeightPx } = computeFrameCssSize(display, targetHeight)
  const bodyWidthPx = Math.max(36, Math.round(targetHeight * 0.62))
  const footPadCss = Math.round((display.footPadPx / display.frameHeightPx) * frameHeightPx)

  // Assemble forbidden zones with Section 4.3 margins:
  // prose +6px, controls +10px, input/focus +10px (kept below stage floor so stage floor sits right at top of input)
  const forbidden: ForbiddenRect[] = []
  for (const r of headerForbidden) {
    forbidden.push({ ...inflateRect(r, 6), kind: 'header' })
  }
  for (const r of proseForbidden) {
    forbidden.push({ ...inflateRect(r, 6), kind: 'prose' })
  }
  for (const r of controlForbidden) {
    forbidden.push({ ...inflateRect(r, 10), kind: 'control' })
  }
  for (const r of inputForbidden) {
    // Keep horizontal +10px and bottom +10px protection; top stops at input edge so stage actor stands cleanly on top edge
    forbidden.push({
      x: r.x - 10,
      y: r.y + 2,
      w: r.w + 20,
      h: r.h + 10,
      kind: 'input',
    })
  }
  for (const r of overlayForbidden) {
    forbidden.push({ ...inflateRect(r, 8), kind: 'overlay' })
  }
  for (let i = 0; i < bubbleRects.length; i++) {
    // Exact bubble interior + 2px border guard (so peek face can sit cleanly 6-32px left of bubble, zero pixels inside bubble)
    forbidden.push({
      ...inflateRect(bubbleRects[i], 2),
      kind: 'bubble',
      sourceId: `bubble-${i}`,
    })
  }

  const anchors: PlaygroundAnchor[] = []
  let stageAnchor: PlaygroundAnchor | null = null
  const bubbleAnchors: PlaygroundAnchor[] = []
  const corridorAnchors: PlaygroundAnchor[] = []

  const rootRect: Rect = { x: 0, y: 0, w: rootWidth, h: rootHeight }
  const effectiveVisible = intersectRects(rootRect, visibleRect) ?? { x: 0, y: 0, w: 0, h: 0 }

  // -------------------------------------------------------------------------
  // Zone A: Stage safe strip above .chat-inputbox (inside topSlot)
  // -------------------------------------------------------------------------
  const stageFloorY = Math.round(stageRect.y + stageRect.h)
  const stageVis = intersectRects(stageRect, effectiveVisible)
  if (stageVis && stageVis.w >= bodyWidthPx + 12 && stageVis.h >= display.minHeightPx * 0.6) {
    // Reserve space away from the right-side fixed hide/tease controls (already in controlForbidden)
    const stageClip: Rect = {
      x: Math.max(effectiveVisible.x, stageRect.x),
      y: Math.max(effectiveVisible.y, stageRect.y - 18),
      w: Math.min(effectiveVisible.x + effectiveVisible.w, stageRect.x + stageRect.w) - Math.max(effectiveVisible.x, stageRect.x),
      h: stageFloorY - Math.max(effectiveVisible.y, stageRect.y - 18) + 2,
    }
    const runway = findSafeHorizontalRunway({
      xMin: stageRect.x + 6,
      xMax: stageRect.x + stageRect.w - 6,
      floorY: stageFloorY,
      bodyWidthPx,
      standingHeightPx: Math.min(targetHeight, Math.max(40, stageRect.h - 4)),
      forbidden: forbidden.filter(f => f.kind !== 'input'),
      clipRect: stageClip,
    })
    if (runway && runway.maxX >= runway.minX) {
      stageAnchor = {
        id: 'stage',
        zone: 'stage',
        minX: runway.minX,
        maxX: runway.maxX,
        floorY: stageFloorY,
        availableHeight: Math.round(stageRect.h),
        clipRect: stageClip,
        allowedFacings: ['right', 'left'],
        layoutVersion,
        peekOnly: false,
        outsideStage: false,
      }
      anchors.push(stageAnchor)
    } else {
      degradeReasons.push('stage_runway_blocked')
    }
  } else {
    degradeReasons.push('stage_not_visible')
  }

  // -------------------------------------------------------------------------
  // Zone B: Visible short .conversation-reader bubble left outer side
  // -------------------------------------------------------------------------
  if (bodyVisibleRect && bubbleRects.length > 0 && !pinchZoomed && !transformFallback) {
    const bodyClip = intersectRects(bodyVisibleRect, effectiveVisible)
    if (bodyClip && bodyClip.w >= 120 && bodyClip.h >= 40) {
      const minPeekWidth = 46 // enough for 32-36px visible face + 6-32px bubble gap + safe left margin
      const minPeekHeight = 36

      // Scan latest visible bubbles (most recent first, capped at 6 per Section 4.3)
      const candidates = bubbleRects.slice(-6).reverse()
      for (let idx = 0; idx < candidates.length; idx++) {
        const bubble = candidates[idx]
        const visBubble = intersectRects(bubble, bodyClip)
        if (!visBubble || visBubble.h < 28) continue

        // Left outer clearance inside .exploration-body to the left of the bubble
        const leftSpaceX = bodyClip.x + 4
        const leftSpaceRight = bubble.x - 3
        const leftWidth = leftSpaceRight - leftSpaceX
        if (leftWidth < minPeekWidth) {
          if (!degradeReasons.includes('bubble_left_too_narrow')) {
            degradeReasons.push('bubble_left_too_narrow')
          }
          continue
        }

        // Clip vertically to the bubble's row so lower body NEVER touches prose/speaker below
        const headBandTop = Math.max(bodyClip.y + 2, bubble.y - 6)
        // Stop cleanly above any prose/control below the bubble in the left column
        let headBandBottom = Math.min(bodyClip.y + bodyClip.h - 2, bubble.y + bubble.h + 10)
        const testCol: Rect = {
          x: Math.max(leftSpaceX, leftSpaceRight - 56),
          y: headBandTop,
          w: Math.min(56, leftWidth),
          h: Math.max(0, headBandBottom - headBandTop),
        }
        for (const f of forbidden) {
          if (f.kind === 'bubble') continue
          if (!rectsIntersect(testCol, f)) continue
          // If obstacle is below the top of the bubble, clamp bottom above it
          if (f.y > headBandTop + minPeekHeight) {
            headBandBottom = Math.min(headBandBottom, f.y - 1)
          } else if (f.y + f.h < headBandBottom - minPeekHeight) {
            // Obstacle above -> no-op unless overlapping
          } else {
            headBandBottom = headBandTop // blocked completely
            break
          }
        }

        const availH = headBandBottom - headBandTop
        if (availH < minPeekHeight) {
          if (!degradeReasons.includes('bubble_vertical_blocked')) {
            degradeReasons.push('bubble_vertical_blocked')
          }
          continue
        }

        // Check if the peek region itself intersects any non-bubble forbidden rect
        const peekClipRect: Rect = {
          x: leftSpaceX,
          y: headBandTop,
          w: leftWidth,
          h: availH,
        }
        const peekFaceTestBox: Rect = {
          x: Math.max(leftSpaceX, bubble.x - 38),
          y: headBandTop + 2,
          w: Math.min(34, leftWidth - 2),
          h: Math.min(36, availH - 2),
        }
        if (rectIntersectsForbidden(peekFaceTestBox, forbidden)) {
          if (!degradeReasons.includes('bubble_peek_obstructed')) {
            degradeReasons.push('bubble_peek_obstructed')
          }
          continue
        }

        // Compute footY so Maomao's headband & eyes sit squarely inside the bubble row:
        // In her 256px frame (scaled to frameHeightPx), top of ribbon is ~0.09*frameH,
        // eyes are at ~0.36..0.44*frameH, chin at ~0.52*frameH.
        // Aligning ribbon top near headBandTop + 1 puts eyes ~28-36px below headBandTop!
        const desiredFrameTop = headBandTop - Math.round(frameHeightPx * 0.06)
        const peekFootY = Math.round(desiredFrameTop + (frameHeightPx - footPadCss))
        // Target footX when fully peeked: center ~20px left of bubble so eyes span [bubble.x - 32, bubble.x - 8]
        const peekMaxX = Math.round(bubble.x - 16)
        const peekMinX = Math.max(Math.round(leftSpaceX + 20), Math.round(bubble.x - 28))

        const anchor: PlaygroundAnchor = {
          id: `bubble-${idx}`,
          zone: 'bubble',
          minX: Math.min(peekMinX, peekMaxX),
          maxX: peekMaxX,
          floorY: peekFootY,
          availableHeight: Math.round(availH),
          clipRect: peekClipRect,
          allowedFacings: ['left', 'right'],
          layoutVersion,
          bubbleRect: bubble,
          peekOnly: true,
          outsideStage: true,
        }
        bubbleAnchors.push(anchor)
        anchors.push(anchor)

        // Bonus: on wide desktop where left side of bubble has huge clear space (>= 2.6 body widths
        // AND full standing height without hitting prose/controls), ALSO expose a corridor runway!
        if (leftWidth >= bodyWidthPx * 2.6 && availH >= targetHeight + 6) {
          const wideRunway = findSafeHorizontalRunway({
            xMin: leftSpaceX + 4,
            xMax: leftSpaceRight - 8,
            floorY: Math.round(headBandBottom - 2),
            bodyWidthPx,
            standingHeightPx: targetHeight,
            forbidden,
            clipRect: peekClipRect,
          })
          if (wideRunway && wideRunway.maxX - wideRunway.minX >= bodyWidthPx * 1.8) {
            const corr: PlaygroundAnchor = {
              id: `corridor-bubble-${idx}`,
              zone: 'corridor',
              minX: wideRunway.minX,
              maxX: wideRunway.maxX,
              floorY: Math.round(headBandBottom - 2),
              availableHeight: Math.round(availH),
              clipRect: peekClipRect,
              allowedFacings: ['right', 'left'],
              layoutVersion,
              bubbleRect: bubble,
              peekOnly: false,
              outsideStage: true,
            }
            corridorAnchors.push(corr)
            anchors.push(corr)
          }
        }
      }
    }
  } else if (bubbleRects.length === 0) {
    degradeReasons.push('no_visible_bubble')
  }

  // -------------------------------------------------------------------------
  // Zone C: Continuous open corridors OUTSIDE topSlot stage
  //   C1. Right-side open band inside .exploration-body (right of 65ch prose on desktop)
  //   C2. Wide dock lateral wings beside .exploration-dock-inner (when card > 780px)
  // -------------------------------------------------------------------------
  if (!pinchZoomed && !transformFallback) {
    // C1: Right-side open space inside .exploration-body (wide desktop)
    if (bodyVisibleRect && bodyRect) {
      const bodyClip = intersectRects(bodyVisibleRect, effectiveVisible)
      if (bodyClip && bodyClip.w >= 540 && bodyClip.h >= targetHeight + 12) {
        // Test a floor near the lower half of the visible body, away from right-aligned bubbles
        const floorY = Math.round(bodyClip.y + bodyClip.h - 6)
        const rightRunway = findSafeHorizontalRunway({
          xMin: bodyClip.x + Math.round(bodyClip.w * 0.52),
          xMax: bodyClip.x + bodyClip.w - 8,
          floorY,
          bodyWidthPx,
          standingHeightPx: targetHeight,
          forbidden,
          clipRect: bodyClip,
        })
        if (rightRunway && rightRunway.maxX - rightRunway.minX >= bodyWidthPx * 1.8) {
          const corr: PlaygroundAnchor = {
            id: 'corridor-body-right',
            zone: 'corridor',
            minX: rightRunway.minX,
            maxX: rightRunway.maxX,
            floorY,
            availableHeight: Math.round(bodyClip.h),
            clipRect: bodyClip,
            allowedFacings: ['left', 'right'],
            layoutVersion,
            peekOnly: false,
            outsideStage: true,
          }
          corridorAnchors.push(corr)
          anchors.push(corr)
        }
      }
    }

    // C2: Continuous wide dock wings (card wider than 780px .exploration-dock-inner)
    // Only open when the wing outside stageRect is genuinely >= bodyWidthPx + 14px (never 12-20px padding!)
    if (stageAnchor) {
      const leftWingW = stageRect.x - effectiveVisible.x
      const rightWingW = (effectiveVisible.x + effectiveVisible.w) - (stageRect.x + stageRect.w)
      const minWingW = bodyWidthPx + 14
      if (leftWingW >= minWingW || rightWingW >= minWingW) {
        const wingClip: Rect = {
          x: effectiveVisible.x + 4,
          y: Math.max(effectiveVisible.y, stageRect.y - 26),
          w: Math.max(0, effectiveVisible.w - 8),
          h: stageFloorY - Math.max(effectiveVisible.y, stageRect.y - 26) + 2,
        }
        const wingRunway = findSafeHorizontalRunway({
          xMin: leftWingW >= minWingW ? effectiveVisible.x + 8 : stageAnchor.minX,
          xMax: rightWingW >= minWingW ? effectiveVisible.x + effectiveVisible.w - 8 : stageAnchor.maxX,
          floorY: stageFloorY,
          bodyWidthPx,
          standingHeightPx: targetHeight,
          forbidden: forbidden.filter(f => f.kind !== 'input'),
          clipRect: wingClip,
        })
        if (
          wingRunway &&
          (wingRunway.minX < stageRect.x - 10 || wingRunway.maxX > stageRect.x + stageRect.w + 10)
        ) {
          const corr: PlaygroundAnchor = {
            id: 'corridor-dock-wide',
            zone: 'corridor',
            minX: wingRunway.minX,
            maxX: wingRunway.maxX,
            floorY: stageFloorY,
            availableHeight: Math.round(wingClip.h),
            clipRect: wingClip,
            allowedFacings: ['right', 'left'],
            layoutVersion,
            peekOnly: false,
            outsideStage: true,
            continuousWithStage: true,
          }
          corridorAnchors.push(corr)
          anchors.push(corr)
        }
      }
    }

    if (corridorAnchors.length === 0) {
      degradeReasons.push('no_wide_corridor')
    }
  } else if (pinchZoomed) {
    degradeReasons.push('pinch_zoomed')
  } else if (transformFallback) {
    degradeReasons.push('non_invertible_transform')
  }

  return {
    layoutVersion,
    rootWidth: Math.round(rootWidth),
    rootHeight: Math.round(rootHeight),
    visibleRect: effectiveVisible,
    stageRect,
    bodyRect,
    bodyVisibleRect,
    inputBoxRect,
    displayHeightPx: targetHeight,
    frameWidthPx,
    frameHeightPx,
    bodyWidthPx,
    footPadCss,
    pinchZoomed,
    transformFallback,
    forbidden,
    anchors,
    stageAnchor,
    bubbleAnchors,
    corridorAnchors,
    degradeReasons,
  }
}

/**
 * Checks whether an element or its ancestors have a non-trivial CSS transform (rotation/skew)
 * or axial scale, returning scaleX/scaleY or signaling fallback.
 */
function inspectRootTransform(rootEl: HTMLElement, rootRect: DOMRect): {
  scaleX: number
  scaleY: number
  fallback: boolean
} {
  const offsetW = rootEl.offsetWidth
  const offsetH = rootEl.offsetHeight
  if (offsetW <= 0 || offsetH <= 0) {
    return { scaleX: 1, scaleY: 1, fallback: false }
  }
  const scaleX = rootRect.width / offsetW
  const scaleY = rootRect.height / offsetH
  if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY) || scaleX <= 0.05 || scaleY <= 0.05) {
    return { scaleX: 1, scaleY: 1, fallback: true }
  }
  // Check for rotation/skew on root or immediate transformed ancestors
  let cur: HTMLElement | null = rootEl
  while (cur && cur !== document.documentElement) {
    const tf = window.getComputedStyle(cur).transform
    if (tf && tf !== 'none') {
      const m = tf.match(/^matrix\(([^)]+)\)$/)
      if (m) {
        const vals = m[1].split(',').map(v => Number(v.trim()))
        // matrix(a, b, c, d, tx, ty): b or c non-zero indicates rotation/skew
        if (vals.length === 6 && (Math.abs(vals[1]) > 0.01 || Math.abs(vals[2]) > 0.01)) {
          return { scaleX: 1, scaleY: 1, fallback: true }
        }
      } else if (tf.startsWith('matrix3d(')) {
        return { scaleX: 1, scaleY: 1, fallback: true }
      }
    }
    cur = cur.parentElement
  }
  return { scaleX, scaleY, fallback: false }
}

/**
 * Measures the live DOM in a single batched `getBoundingClientRect()` pass and produces
 * a `PlaygroundLayoutSnapshot` in local CSS px relative to `rootEl`.
 */
export function measurePlaygroundLayout(params: {
  rootEl: HTMLElement
  stageEl: HTMLElement
  bodyEl?: HTMLElement | null
  inputBoxEl?: HTMLElement | null
  display: CharacterDisplayConfig
  layoutVersion: number
}): PlaygroundLayoutSnapshot | null {
  const { rootEl, stageEl, bodyEl, inputBoxEl, display, layoutVersion } = params
  const rootDomRect = rootEl.getBoundingClientRect()
  if (rootDomRect.width < 120 || rootDomRect.height < 80) return null

  const { scaleX, scaleY, fallback: transformFallback } = inspectRootTransform(rootEl, rootDomRect)
  const invX = 1 / scaleX
  const invY = 1 / scaleY

  const toLocal = (r: DOMRect): Rect => ({
    x: (r.left - rootDomRect.left) * invX,
    y: (r.top - rootDomRect.top) * invY,
    w: r.width * invX,
    h: r.height * invY,
  })

  const rootWidth = rootDomRect.width * invX
  const rootHeight = rootDomRect.height * invY

  // Viewport + visualViewport intersection (never double-multiplying by vv.scale per Section 4.3)
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  const pinchZoomed = Boolean(vv && vv.scale > 1.03)
  const vpLeft = vv ? vv.offsetLeft : 0
  const vpTop = vv ? vv.offsetTop : 0
  const vpW = vv ? vv.width : window.innerWidth
  const vpH = vv ? vv.height : window.innerHeight
  const viewportInLocal: Rect = {
    x: (vpLeft - rootDomRect.left) * invX,
    y: (vpTop - rootDomRect.top) * invY,
    w: vpW * invX,
    h: vpH * invY,
  }

  let visibleRect: Rect = intersectRects({ x: 0, y: 0, w: rootWidth, h: rootHeight }, viewportInLocal) ?? {
    x: 0,
    y: 0,
    w: 0,
    h: 0,
  }

  // Intersect with any clipping ancestor (overflow: hidden/clip/auto/scroll)
  let anc = rootEl.parentElement
  while (anc && anc !== document.body && anc !== document.documentElement) {
    const cs = window.getComputedStyle(anc)
    if (
      cs.overflowX === 'hidden' ||
      cs.overflowX === 'clip' ||
      cs.overflowY === 'hidden' ||
      cs.overflowY === 'clip' ||
      cs.overflowY === 'auto' ||
      cs.overflowY === 'scroll'
    ) {
      const inter = intersectRects(visibleRect, toLocal(anc.getBoundingClientRect()))
      if (!inter) {
        visibleRect = { x: 0, y: 0, w: 0, h: 0 }
        break
      }
      visibleRect = inter
    }
    anc = anc.parentElement
  }

  const stageRect = toLocal(stageEl.getBoundingClientRect())
  const bodyRect = bodyEl ? toLocal(bodyEl.getBoundingClientRect()) : null
  const bodyVisibleRect = bodyRect ? intersectRects(bodyRect, visibleRect) : null
  const inputBoxRect = inputBoxEl ? toLocal(inputBoxEl.getBoundingClientRect()) : null

  // Collect elements in one batched read pass (purely bounding boxes, NEVER reads text content)
  const collectVisible = (selector: string, scope: Element = rootEl): Rect[] => {
    const out: Rect[] = []
    const nodes = scope.querySelectorAll<HTMLElement>(selector)
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      if (node.closest('.chat-companion-playground-layer')) continue
      // Skip hidden content inside closed <details> (modern Chromium uses content-visibility: hidden, which can still report non-zero rects!)
      const parentDetails = node.closest('details')
      if (parentDetails && !parentDetails.open && !node.closest('summary')) continue
      const r = node.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) continue
      const local = toLocal(r)
      if (rectsIntersect(local, visibleRect, 0)) {
        out.push(local)
      }
    }
    return out
  }

  const bubbleRects = bodyEl
    ? collectVisible('.conversation-reader', bodyEl).slice(-6)
    : []

  const headerForbidden = collectVisible('.exploration-head')
  const proseForbidden = collectVisible(
    '.exploration-empty-lead, .exploration-answer, .exploration-meta, .exploration-draft-kept, .conversation-speaker, .conversation-sources, .exploration-cards, .wc-trace, .chat-progress',
  )
  const controlForbidden = collectVisible(
    '.exploration-starter-btn, .exploration-starter-grid, .wc-follow, .exploration-inline-retry, .chat-companion-controls, .chat-companion-toggle, .exploration-save-link, .exploration-dock-card',
  )
  const inputForbidden = inputBoxRect ? [inputBoxRect] : collectVisible('.chat-inputbox')
  const overlayForbidden = collectVisible('.chat-tray, .chat-notice, .exploration-sessions[open] .exploration-sessions-panel')

  return buildPlaygroundLayout({
    layoutVersion,
    rootWidth,
    rootHeight,
    visibleRect,
    stageRect,
    bodyRect,
    bodyVisibleRect,
    inputBoxRect,
    bubbleRects,
    proseForbidden,
    controlForbidden,
    inputForbidden,
    headerForbidden,
    overlayForbidden,
    display,
    pinchZoomed,
    transformFallback,
  })
}
