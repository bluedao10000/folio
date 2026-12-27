import {
  APOTHECARY_BARRIERS,
  APOTHECARY_CURTAINS,
  APOTHECARY_SURFACES,
  ROOM_FLOOR_Y,
  ROOM_WORLD_WIDTH,
  clamp,
  surfacePoint,
} from '../content/apothecary'
import {
  MAX_LINK_STRETCH_RATIO,
  MAX_WIND_DEPTH,
  type CurtainState,
  type DynamicBodyState,
  type LoosePaper,
  type PaperSwallow,
  type ProjectedShadow,
  type RoomLink,
  type RoomLinkEndpoint,
  type RoomThing,
} from '../types'

export function createDynamicBody(thing: RoomThing): DynamicBodyState {
  const pt = surfacePoint(thing.placement)
  return {
    instanceId: thing.instanceId,
    x: pt.bodyX,
    y: pt.bodyY,
    angle: thing.crooked ? 0.08 : 0,
    angVel: 0,
    ribbonFlutter: 0,
    spinAngle: 0,
    spinVel: 0,
    lastWindCauseId: '',
    lastWindDepth: 0,
    windDir: thing.facing,
    windStrength: 0,
    glowPulse: 0,
    sparksUntil: 0,
  }
}

export function getCurtainBounds(side: 'left' | 'right', curtains: CurtainState): { xMin: number; xMax: number; topY: number; bottomY: number; open: number } {
  const spec = APOTHECARY_CURTAINS[side]
  const open = clamp(side === 'left' ? curtains.leftOpen : curtains.rightOpen, 0, 1)
  const fullWidth = Math.abs(spec.closedInnerX - spec.anchorX)
  // Even when pulled open (open = 1), a gathered bundle of cloth ~26% width remains near the wall
  const activeWidth = fullWidth * (1 - open * 0.74)
  if (side === 'left') {
    return {
      xMin: spec.anchorX,
      xMax: spec.anchorX + activeWidth,
      topY: spec.topY,
      bottomY: spec.bottomY,
      open,
    }
  }
  return {
    xMin: spec.anchorX - activeWidth,
    xMax: spec.anchorX,
    topY: spec.topY,
    bottomY: spec.bottomY,
    open,
  }
}

/**
 * Real 2D ray-projection shadow solver.
 * Projects every lit lamp through every silhouette-casting thing onto either curtain plane.
 * - Closer lamp to caster => larger, bolder shadow.
 * - Lamp off, caster behind curtain plane, or curtain drawn open past shadow => shadow disappears or clips.
 */
export function computeProjectedShadows(
  things: readonly RoomThing[],
  bodies: ReadonlyMap<string, DynamicBodyState>,
  curtains: CurtainState,
  playerHeldId: string | null,
): ProjectedShadow[] {
  const shadows: ProjectedShadow[] = []
  const litLamps = things.filter(t => t.kind === 'lamp' && t.lit)
  if (litLamps.length === 0) return shadows

  const sides: Array<'left' | 'right'> = ['left', 'right']

  for (const lamp of litLamps) {
    const lampBody = bodies.get(lamp.instanceId)
    if (!lampBody) continue
    const lx = lampBody.x
    const ly = lampBody.y - 6

    for (const caster of things) {
      if (caster.instanceId === lamp.instanceId) continue
      const casterBody = bodies.get(caster.instanceId)
      if (!casterBody) continue
      const cx = casterBody.x
      const cy = casterBody.y

      // Distance between lamp and caster determines cone reach & magnification
      const dxLC = cx - lx
      const dyLC = cy - ly
      const distLC = Math.hypot(dxLC, dyLC)
      if (distLC < 24 || distLC > 540) continue

      for (const side of sides) {
        const bounds = getCurtainBounds(side, curtains)
        const planeX = side === 'left' ? bounds.xMin + 24 : bounds.xMax - 24

        // Caster MUST sit strictly between the lamp and the curtain plane!
        // For left curtain: lx > cx > planeX (ray goes left, dxLC < 0).
        // For right curtain: lx < cx < planeX (ray goes right, dxLC > 0).
        if (side === 'left') {
          if (!(lx > cx + 18 && cx > bounds.xMin + 8)) continue
        } else {
          if (!(lx < cx - 18 && cx < bounds.xMax - 8)) continue
        }

        // Check if caster itself is tucked behind the curtain edge when curtain is closed
        // (If player drags caster all the way behind the outer edge, no projection)
        const dirSign = side === 'left' ? -1 : 1
        if (Math.sign(dxLC) !== dirSign) continue

        // Project ray from (lx, ly) through (cx, cy) onto the curtain surface plane
        const projX = side === 'left'
          ? clamp(bounds.xMin + 0.45 * (bounds.xMax - bounds.xMin) + (cx - bounds.xMax) * 0.25, bounds.xMin + 14, bounds.xMax - 14)
          : clamp(bounds.xMax - 0.45 * (bounds.xMax - bounds.xMin) + (cx - bounds.xMin) * 0.25, bounds.xMin + 14, bounds.xMax - 14)

        const tRay = (planeX - lx) / dxLC
        if (tRay < 1.02 || tRay > 4.2) continue
        const projY = ly + dyLC * tRay

        // Must land within the curtain cloth vertical span (with slight softness margin)
        if (projY < bounds.topY - 22 || projY > bounds.bottomY + 26) continue

        // Curtain opening truncates shadows! Drawing the curtain open past ~85% extinguishes the shadow cleanly.
        const visibleRatio = clamp((0.88 - bounds.open) / 0.88, 0, 1)
        if (visibleRatio <= 0.08) continue

        // Closer lamp => bigger shadow (inverse distance scaling)
        const scale = clamp(1.95 - (distLC / 420) * 1.15, 0.72, 1.95)
        const distanceFalloff = clamp(1 - distLC / 560, 0.16, 1)
        const heldBoost = playerHeldId === lamp.instanceId || playerHeldId === caster.instanceId ? 1.05 : 1
        const opacity = clamp(distanceFalloff * visibleRatio * 0.78 * heldBoost, 0, 0.85)
        if (opacity < 0.08) continue

        shadows.push({
          id: `${lamp.instanceId}->${caster.instanceId}@${side}`,
          lampId: lamp.instanceId,
          casterId: caster.instanceId,
          casterKind: caster.kind,
          curtainSide: side,
          x: projX,
          y: clamp(projY, bounds.topY + 42 * scale, bounds.bottomY - 40 * scale),
          scale,
          angle: casterBody.angle,
          opacity,
          visibleRatio,
        })
      }
    }
  }

  return shadows
}

export function resolveEndpointWorldPos(
  endpoint: RoomLinkEndpoint,
  things: readonly RoomThing[],
  bodies: ReadonlyMap<string, DynamicBodyState>,
): { x: number; y: number } | null {
  if (endpoint.kind === 'anchor') {
    const spec = APOTHECARY_SURFACES[endpoint.surfaceId]
    if (!spec) return null
    const u = clamp(endpoint.u, 0.04, 0.96)
    return { x: spec.x1 + (spec.x2 - spec.x1) * u, y: spec.y }
  }
  const thing = things.find(t => t.instanceId === endpoint.instanceId)
  const body = bodies.get(endpoint.instanceId)
  if (!thing || !body) return null
  if (endpoint.socket === 'top') {
    return { x: body.x - Math.sin(body.angle) * 24, y: body.y - Math.cos(body.angle) * 24 }
  }
  if (endpoint.socket === 'base') {
    return { x: body.x + Math.sin(body.angle) * 22, y: body.y + Math.cos(body.angle) * 22 }
  }
  return { x: body.x + thing.facing * 20, y: body.y }
}

export function linkEndpointKey(endpoint: RoomLinkEndpoint): string {
  return endpoint.kind === 'thing'
    ? `thing:${endpoint.instanceId}:${endpoint.socket}`
    : `anchor:${endpoint.surfaceId}:${Math.round(endpoint.u * 100)}`
}

/** Validates adding a red-thread link: 1 link per socket, no self-link, no graph cycles. */
export function canAddRoomLink(existingLinks: readonly RoomLink[], from: RoomLinkEndpoint, to: RoomLinkEndpoint): boolean {
  const fromKey = linkEndpointKey(from)
  const toKey = linkEndpointKey(to)
  if (fromKey === toKey) return false
  if (from.kind === 'thing' && to.kind === 'thing' && from.instanceId === to.instanceId) return false

  for (const link of existingLinks) {
    const a = linkEndpointKey(link.from)
    const b = linkEndpointKey(link.to)
    if (a === fromKey || b === fromKey || a === toKey || b === toKey) return false
  }

  // Prevent cycles between thing nodes (BFS over existing thing-to-thing edges)
  if (from.kind === 'thing' && to.kind === 'thing') {
    const adj = new Map<string, string[]>()
    for (const link of existingLinks) {
      if (link.from.kind === 'thing' && link.to.kind === 'thing') {
        const u = link.from.instanceId
        const v = link.to.instanceId
        adj.set(u, [...(adj.get(u) ?? []), v])
        adj.set(v, [...(adj.get(v) ?? []), u])
      }
    }
    const visited = new Set<string>([from.instanceId])
    const queue = [from.instanceId]
    while (queue.length > 0) {
      const curr = queue.shift()!
      if (curr === to.instanceId) return false
      for (const next of adj.get(curr) ?? []) {
        if (!visited.has(next)) {
          visited.add(next)
          queue.push(next)
        }
      }
    }
  }

  return true
}

function isWindBlocked(x1: number, y1: number, x2: number, y2: number): boolean {
  const minX = Math.min(x1, x2)
  const maxX = Math.max(x1, x2)
  const avgY = (y1 + y2) * 0.5
  for (const barrier of APOTHECARY_BARRIERS) {
    if (!barrier.blocksWind) continue
    if (avgY >= barrier.y1 && avgY <= barrier.y2 && maxX >= barrier.x1 && minX <= barrier.x2) {
      // Only blocks if barrier lies strictly between x1 and x2
      const bx = (barrier.x1 + barrier.x2) * 0.5
      if (bx > minX && bx < maxX) return true
    }
  }
  return false
}

export type PhysicsStepResult = {
  detachedLinkIds: string[]
  windGusts: Array<{ sourceId: string; dir: 1 | -1; strength: number; causeId: string }>
  swayingDolls: Array<{ dollId: string; amplitude: number }>
  spawnedPapers: LoosePaper[]
}

/**
 * Deterministic fixed-step room physics:
 * 1. Windmill rotor decay & directional wind emission (cycle-safe via causeId + MAX_WIND_DEPTH).
 * 2. Hanging pendulum motion (wind pushes hanging dolls/lamps; standing dolls only flutter ribbons!).
 * 3. Red-thread elastic coupling & overstretch clean detach.
 * 4. Loose papers & folded paper swallows drifting in active wind.
 */
export function stepRoomPhysics(params: {
  dt: number
  simTime: number
  things: readonly RoomThing[]
  bodies: Map<string, DynamicBodyState>
  links: readonly RoomLink[]
  playerHeldId: string | null
  maomaoHeldId: string | null
  loosePapers: LoosePaper[]
  swallows: PaperSwallow[]
  reducedMotion: boolean
}): PhysicsStepResult {
  const { dt, simTime, things, bodies, links, playerHeldId, maomaoHeldId, loosePapers, swallows, reducedMotion } = params
  const detachedLinkIds: string[] = []
  const windGusts: PhysicsStepResult['windGusts'] = []
  const swayingDolls: PhysicsStepResult['swayingDolls'] = []
  const spawnedPapers: LoosePaper[] = []

  // Ensure every thing has a dynamic body
  const activeIds = new Set(things.map(t => t.instanceId))
  for (const id of Array.from(bodies.keys())) {
    if (!activeIds.has(id)) bodies.delete(id)
  }
  for (const thing of things) {
    if (!bodies.has(thing.instanceId)) {
      bodies.set(thing.instanceId, createDynamicBody(thing))
    }
  }

  // 1. Update windmill rotors & emit wind vectors
  const windFields: Array<{
    sourceId: string
    x: number
    y: number
    dir: 1 | -1
    strength: number
    causeId: string
    depth: number
  }> = []

  for (const thing of things) {
    const body = bodies.get(thing.instanceId)!
    body.glowPulse = (body.glowPulse + dt * (thing.lit ? 2.4 : 0.6)) % (Math.PI * 2)

    if (thing.kind === 'windmill') {
      const held = thing.instanceId === playerHeldId || thing.instanceId === maomaoHeldId
      if (held) {
        // Holding a windmill damps its blades immediately (real physical intervention!)
        body.spinVel *= Math.exp(-dt * 12)
      } else {
        body.spinVel *= Math.exp(-dt * 0.92)
      }
      if (Math.abs(body.spinVel) < 0.08) body.spinVel = 0
      body.spinAngle = (body.spinAngle + body.spinVel * dt) % (Math.PI * 2)
      const speed = Math.abs(body.spinVel)
      const strength = held ? 0 : clamp((speed - 0.8) / 8.5, 0, 1)
      body.windStrength = strength
      body.windDir = body.spinVel >= 0 ? thing.facing : (thing.facing === 1 ? -1 : 1)

      if (strength > 0.14) {
        const causeId = body.lastWindCauseId || `spin:${thing.instanceId}:${Math.floor(simTime * 2)}`
        windFields.push({
          sourceId: thing.instanceId,
          x: body.x,
          y: body.y,
          dir: body.windDir,
          strength,
          causeId,
          depth: body.lastWindDepth,
        })
        if (strength > 0.35) {
          windGusts.push({ sourceId: thing.instanceId, dir: body.windDir, strength, causeId })
        }
      }
    } else {
      body.windStrength = 0
    }
  }

  // 2. Apply wind forces to other objects (respecting support mode & cycle prevention)
  for (const thing of things) {
    const body = bodies.get(thing.instanceId)!
    const isHeld = thing.instanceId === playerHeldId || thing.instanceId === maomaoHeldId
    const restPt = surfacePoint(thing.placement)

    let windForceX = 0
    for (const field of windFields) {
      if (field.sourceId === thing.instanceId) continue
      const dx = body.x - field.x
      const dy = body.y - field.y
      // Wind blows primarily in field.dir within a 560px cone
      if (Math.sign(dx) !== field.dir && Math.abs(dx) > 40) continue
      const dist = Math.hypot(dx, dy * 1.35)
      if (dist > 580) continue
      if (isWindBlocked(field.x, field.y, body.x, body.y)) continue

      const falloff = clamp(1 - dist / 580, 0, 1)
      const crossSection = thing.kind === 'doll' ? 1.25 : thing.kind === 'windmill' ? 0.65 : 0.45
      windForceX += field.dir * field.strength * falloff * crossSection

      // Secondary windmill spin ONLY if depth < MAX_WIND_DEPTH and distinct causeId (prevents perpetual motion!)
      if (
        thing.kind === 'windmill' &&
        !isHeld &&
        field.depth + 1 < MAX_WIND_DEPTH &&
        body.lastWindCauseId !== field.causeId &&
        field.strength * falloff > 0.36
      ) {
        body.lastWindCauseId = field.causeId
        body.lastWindDepth = field.depth + 1
        // Energy strictly decays (< 0.45x) on secondary hop
        body.spinVel += field.dir * field.strength * falloff * 3.1
      }
    }

    // Ribbon flutter happens for BOTH hanging and standing dolls (standing doll does NOT swing body!)
    const targetFlutter = Math.abs(windForceX) * 1.6 + (thing.trim === 'windmill' ? 0.25 : 0)
    body.ribbonFlutter += (targetFlutter - body.ribbonFlutter) * clamp(dt * 8, 0, 1)

    if (isHeld) {
      // Position controlled externally by player drag or Maomao's hand; gently relax angle
      body.angle += (0 - body.angle) * clamp(dt * 10, 0, 1)
      body.angVel = 0
      continue
    }

    if (thing.placement.support === 'hanging') {
      const restAngle = thing.crooked ? 0.08 : 0
      const hangLen = clamp(thing.placement.hangLength ?? 92, 54, 165)
      const gravityK = 24 / (hangLen / 92)
      const torque = -gravityK * Math.sin(body.angle - restAngle) + (reducedMotion ? 0 : windForceX * 7.8)
      body.angVel += torque * dt
      body.angVel *= Math.exp(-dt * 1.45)
      body.angle = clamp(body.angle + body.angVel * dt, -0.78, 0.78)
      body.x = restPt.anchorX + Math.sin(body.angle) * hangLen
      body.y = restPt.anchorY + Math.cos(body.angle) * hangLen

      if (thing.kind === 'doll' && Math.abs(body.angle - restAngle) > 0.11) {
        swayingDolls.push({ dollId: thing.instanceId, amplitude: Math.abs(body.angle - restAngle) })
      }
    } else {
      // Standing object rests firmly on its surface; wind only flutters ribbon/leaves, NEVER swings its base!
      const restAngle = thing.crooked ? 0.055 : 0
      body.angVel += (-18 * (body.angle - restAngle)) * dt
      body.angVel *= Math.exp(-dt * 8)
      body.angle = clamp(body.angle + body.angVel * dt, -0.22, 0.22)
      body.x = restPt.bodyX
      body.y = restPt.bodyY
    }
  }

  // 3. Solve red-thread links (elastic pull + taut overstretch clean detach)
  for (const link of links) {
    const p1 = resolveEndpointWorldPos(link.from, things, bodies)
    const p2 = resolveEndpointWorldPos(link.to, things, bodies)
    if (!p1 || !p2) {
      detachedLinkIds.push(link.linkId)
      continue
    }
    const dx = p2.x - p1.x
    const dy = p2.y - p1.y
    const dist = Math.hypot(dx, dy)
    const maxLen = Math.max(96, link.restLength * MAX_LINK_STRETCH_RATIO)
    if (dist > maxLen) {
      detachedLinkIds.push(link.linkId)
      continue
    }
    if (dist > link.restLength && dist > 1) {
      const excess = (dist - link.restLength) / Math.max(40, link.restLength)
      const dirX = dx / dist
      const applyTug = (ep: RoomLinkEndpoint, sign: number) => {
        if (ep.kind !== 'thing') return
        const thing = things.find(t => t.instanceId === ep.instanceId)
        const body = bodies.get(ep.instanceId)
        if (!thing || !body) return
        if (thing.locked || ep.instanceId === playerHeldId || ep.instanceId === maomaoHeldId) return
        if (thing.placement.support === 'hanging') {
          body.angVel += sign * dirX * excess * 9.5 * dt
        } else if (thing.kind === 'windmill') {
          body.spinVel += sign * dirX * excess * 4.5 * dt
        } else {
          body.angVel += sign * dirX * excess * 1.8 * dt
        }
      }
      applyTug(link.from, 1)
      applyTug(link.to, -1)
    }
  }

  // 4. Step drifting loose medicinal papers & folded paper swallows
  for (let i = loosePapers.length - 1; i >= 0; i--) {
    const paper = loosePapers[i]
    paper.life -= dt
    if (paper.life <= 0) {
      loosePapers.splice(i, 1)
      continue
    }
    let windAx = 0
    for (const f of windFields) {
      const dist = Math.hypot(paper.x - f.x, paper.y - f.y)
      if (dist < 540) windAx += f.dir * f.strength * (1 - dist / 540) * 320
    }
    paper.vx = (paper.vx + windAx * dt) * Math.exp(-dt * 1.2)
    paper.vy = Math.min(180, paper.vy + 220 * dt)
    paper.x = clamp(paper.x + paper.vx * dt, 36, ROOM_WORLD_WIDTH - 36)
    paper.y += paper.vy * dt
    paper.angle += paper.vAngle * dt
    if (paper.y >= ROOM_FLOOR_Y - 12) {
      paper.y = ROOM_FLOOR_Y - 12
      paper.vy = 0
      paper.vx *= 0.82
      paper.vAngle *= 0.75
    }
  }

  for (let i = swallows.length - 1; i >= 0; i--) {
    const bird = swallows[i]
    bird.life -= dt
    if (bird.life <= 0 || bird.x < -60 || bird.x > ROOM_WORLD_WIDTH + 60) {
      swallows.splice(i, 1)
      continue
    }
    bird.x += bird.vx * dt
    bird.y += bird.vy * dt + Math.sin(simTime * 6 + i) * 26 * dt
    bird.angle = Math.atan2(bird.vy, bird.vx)
  }

  return { detachedLinkIds, windGusts, swayingDolls, spawnedPapers }
}
