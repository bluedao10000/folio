import {
  APOTHECARY_CURTAINS,
  APOTHECARY_SURFACES,
  ROOM_FLOOR_Y,
  ROOM_WORLD_WIDTH,
  clamp,
  surfacePoint,
} from '../content/apothecary'
import {
  type CraftRuntimeState,
  type DynamicBodyState,
  type LoosePaper,
  type MaomaoGoalKind,
  type MaomaoState,
  type ProjectedShadow,
  type RoomHabits,
  type RoomLink,
  type RoomPerceptionEvent,
  type RoomSurfaceId,
  type RoomThing,
} from '../types'
import { canAddRoomLink } from './physics'

export class SeededRng {
  private state: number
  constructor(seed: number) {
    this.state = (Math.floor(seed) >>> 0) || 0x9e3779b9
  }
  next(): number {
    let x = this.state
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.state = x >>> 0
    return (this.state % 1_000_000) / 1_000_000
  }
  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }
  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length) % items.length]
  }
}

export function createInitialMaomaoState(): MaomaoState {
  return {
    x: 560,
    y: ROOM_FLOOR_Y,
    vx: 0,
    vy: 0,
    surfaceId: 'desk',
    facing: -1,
    phase: 'idle',
    goal: null,
    holdingId: null,
    reachingId: null,
    reachProgress: 0,
    energy: 0.78,
    speech: '',
    speechUntil: 0,
    rememberedShadow: null,
    cooldowns: {},
    peekSide: null,
    peekAmount: 0,
    interruptedUntil: 0,
    squash: 0,
    animTime: 0,
  }
}

export function detectShadowEvents(
  prevShadows: readonly ProjectedShadow[],
  nextShadows: readonly ProjectedShadow[],
  things: readonly RoomThing[],
): RoomPerceptionEvent[] {
  const events: RoomPerceptionEvent[] = []
  const prevById = new Map(prevShadows.map(s => [s.id, s]))
  const nextById = new Map(nextShadows.map(s => [s.id, s]))

  for (const next of nextShadows) {
    const prev = prevById.get(next.id)
    if (!prev) {
      events.push({
        type: 'shadow_appeared',
        lampId: next.lampId,
        casterId: next.casterId,
        curtainSide: next.curtainSide,
        scale: next.scale,
      })
    } else {
      const delta = Math.hypot(next.x - prev.x, next.y - prev.y) + Math.abs(next.scale - prev.scale) * 28 + Math.abs(next.angle - prev.angle) * 40
      if (delta > 14) {
        events.push({
          type: 'shadow_moved',
          lampId: next.lampId,
          casterId: next.casterId,
          curtainSide: next.curtainSide,
          delta,
        })
      }
    }
  }

  for (const prev of prevShadows) {
    if (!nextById.has(prev.id)) {
      const lamp = things.find(t => t.instanceId === prev.lampId)
      const caster = things.find(t => t.instanceId === prev.casterId)
      const reason = !lamp || !caster ? 'removed' : !lamp.lit ? 'lamp_off' : 'moved_away'
      events.push({
        type: 'shadow_vanished',
        lampId: prev.lampId,
        casterId: prev.casterId,
        reason,
      })
    }
  }

  return events
}

type CandidateGoal = {
  kind: MaomaoGoalKind
  score: number
  targetId?: string
  targetSurface?: RoomSurfaceId
  targetU?: number
  side?: 'left' | 'right'
  duration: number
}

function walkableApproachForPoint(x: number, y: number): { surfaceId: RoomSurfaceId; targetX: number } {
  const shelfLeft = APOTHECARY_SURFACES['shelf-left']
  const shelfRight = APOTHECARY_SURFACES['shelf-right']
  if (y < 450 && x >= shelfLeft.x1 - 24 && x <= shelfLeft.x2 + 24) {
    return { surfaceId: 'shelf-left', targetX: clamp(x, shelfLeft.x1 + 26, shelfLeft.x2 - 26) }
  }
  if (y < 450 && x >= shelfRight.x1 - 24 && x <= shelfRight.x2 + 24) {
    return { surfaceId: 'shelf-right', targetX: clamp(x, shelfRight.x1 + 26, shelfRight.x2 - 26) }
  }
  return { surfaceId: 'desk', targetX: clamp(x, 110, ROOM_WORLD_WIDTH - 110) }
}

export type MaomaoActionCallbacks = {
  onSpinWindmill: (windmillId: string, dir: 1 | -1) => void
  onNudgeDoll: (dollId: string, impulse: number) => void
  onPlaceBorrowedThing: (thingId: string, surfaceId: RoomSurfaceId, u: number) => void
  onTieThread: (dollId: string, anchorSurface: RoomSurfaceId, u: number) => void
  onWorkCraftMat: (dt: number) => void
  onCatchPaper: (paperId: string) => void
  onSay: (text: string, duration?: number) => void
}

export function notifyMaomaoSnatched(
  maomao: MaomaoState,
  instanceId: string,
  simTime: number,
  habits: RoomHabits,
): RoomPerceptionEvent | null {
  let fromPhase: 'reach' | 'carry' | 'play' | null = null
  if (maomao.holdingId === instanceId) {
    fromPhase = 'carry'
    maomao.holdingId = null
  } else if (maomao.reachingId === instanceId) {
    fromPhase = 'reach'
    maomao.reachingId = null
    maomao.reachProgress = 0
  } else if (maomao.goal?.targetId === instanceId) {
    fromPhase = 'play'
  }
  if (!fromPhase) return null

  maomao.goal = null
  maomao.phase = 'surprised'
  maomao.vx = 0
  maomao.interruptedUntil = simTime + 1.15
  maomao.squash = 0.24
  habits.interruptions += 1
  const lines =
    fromPhase === 'carry'
      ? ['哎，刚拿到手就被顺走了……', '你要自己摆这里？好吧。', '手真快，让给你。']
      : fromPhase === 'reach'
        ? ['唔，你也正要动它呀。', '行，那我换个法子。']
        : ['哦？原来你想这么摆。', '那我换一边看看。']
  maomao.speech = lines[habits.interruptions % lines.length]
  maomao.speechUntil = simTime + 2.4
  return { type: 'object_snatched', instanceId, fromPhase }
}

function chooseNextGoal(params: {
  maomao: MaomaoState
  simTime: number
  things: readonly RoomThing[]
  bodies: ReadonlyMap<string, DynamicBodyState>
  shadows: readonly ProjectedShadow[]
  links: readonly RoomLink[]
  craft: CraftRuntimeState | null
  loosePapers: readonly LoosePaper[]
  playerHeldId: string | null
  habits: RoomHabits
  rng: SeededRng
}): CandidateGoal {
  const { maomao, simTime, things, bodies, shadows, links, craft, loosePapers, playerHeldId, habits, rng } = params
  const candidates: CandidateGoal[] = []
  const onCooldown = (kind: MaomaoGoalKind) => (maomao.cooldowns[kind] ?? 0) > simTime

  // 1. Always allow natural resting / watching (prevents frantic jitter)
  candidates.push({
    kind: 'rest',
    score: 0.75 + (1 - maomao.energy) * 1.6 + rng.range(0, 0.35),
    duration: rng.range(2.2, 4.2),
  })

  // 2. Active craft mat takes strong natural curiosity when pieces exist
  if (craft && craft.active && !onCooldown('craft_work')) {
    candidates.push({
      kind: 'craft_work',
      score: 2.8 + habits.crafting * 0.8 + rng.range(0, 0.4),
      duration: 6.5,
    })
  }

  // 3. Loose paper blowing through the room? Chase it!
  const driftingPaper = loosePapers.find(p => p.life > 1.2)
  if (driftingPaper && !onCooldown('chase_paper')) {
    candidates.push({
      kind: 'chase_paper',
      score: 2.55 + rng.range(0, 0.4),
      targetId: driftingPaper.id,
      duration: 4.0,
    })
  }

  // 4. Shadow play! If a real projected shadow is on the curtain, Maomao loves making it nod or peeking beside it!
  const dollShadow = shadows.find(s => s.casterKind === 'doll' && s.opacity > 0.14) ?? shadows[0]
  if (dollShadow) {
    maomao.rememberedShadow = {
      casterId: dollShadow.casterId,
      curtainSide: dollShadow.curtainSide,
      at: simTime,
    }
    const caster = things.find(t => t.instanceId === dollShadow.casterId)
    const windmill = things.find(
      t => t.kind === 'windmill' && t.instanceId !== playerHeldId && !t.locked,
    )

    // Counterfactual check: if a free windmill exists and isn't held by player, spinning it makes the shadow dance!
    // If the player holds the windmill (or none exists), Maomao prefers nudging the doll directly!
    if (windmill && !onCooldown('spin_windmill')) {
      candidates.push({
        kind: 'spin_windmill',
        targetId: windmill.instanceId,
        score: 2.35 + habits.windPlay * 0.9 + rng.range(0, 0.45),
        duration: 4.5,
      })
    }

    if (caster && caster.instanceId !== playerHeldId && !onCooldown('nudge_doll')) {
      const windmillBlockedBonus = !windmill ? 1.15 : 0
      candidates.push({
        kind: 'nudge_doll',
        targetId: caster.instanceId,
        score: 2.05 + windmillBlockedBonus + habits.shadowPlay * 0.95 + rng.range(0, 0.45),
        duration: 4.2,
      })
    }

    if (!onCooldown('peek_curtain')) {
      candidates.push({
        kind: 'peek_curtain',
        side: dollShadow.curtainSide,
        targetId: dollShadow.casterId,
        score: 2.15 + habits.curtainHide * 0.85 + rng.range(0, 0.5),
        duration: 5.2,
      })
    }

    if (!onCooldown('watch_shadow')) {
      candidates.push({
        kind: 'watch_shadow',
        targetId: dollShadow.casterId,
        side: dollShadow.curtainSide,
        score: 1.55 + habits.shadowPlay * 0.5 + rng.range(0, 0.35),
        duration: 3.4,
      })
    }
  } else if (maomao.rememberedShadow && simTime - maomao.rememberedShadow.at < 28 && !onCooldown('borrow_lamp')) {
    // No active shadow right now, but she remembers one! Try borrowing an unlocked, idle lit lamp (NEVER a locked or player-held one)
    const idleLitLamp = things.find(
      t =>
        t.kind === 'lamp' &&
        t.lit &&
        !t.locked &&
        t.instanceId !== playerHeldId,
    )
    const doll = things.find(t => t.instanceId === maomao.rememberedShadow?.casterId)
    if (idleLitLamp && doll) {
      const targetSurface: RoomSurfaceId = doll.placement.surfaceId.includes('right') ? 'shelf-right' : 'shelf-left'
      const targetU = targetSurface === 'shelf-left' ? 0.88 : 0.12
      candidates.push({
        kind: 'borrow_lamp',
        targetId: idleLitLamp.instanceId,
        targetSurface,
        targetU,
        score: 2.3 + habits.shadowPlay * 0.7 + rng.range(0, 0.35),
        duration: 6.5,
      })
    }
  }

  // 5. General windmill curiosity even without shadow
  if (!onCooldown('spin_windmill')) {
    const mill = things.find(t => t.kind === 'windmill' && t.instanceId !== playerHeldId)
    if (mill) {
      candidates.push({
        kind: 'spin_windmill',
        targetId: mill.instanceId,
        score: 1.45 + habits.windPlay * 0.6 + rng.range(0, 0.45),
        duration: 4.2,
      })
    }
  }

  // 6. Tie a removable red thread from an unlinked hanging doll to a nearby hook
  if (!onCooldown('tie_thread')) {
    const unlinkedDoll = things.find(
      t =>
        t.kind === 'doll' &&
        !t.locked &&
        t.instanceId !== playerHeldId &&
        t.placement.support === 'hanging' &&
        !links.some(
          l =>
            (l.from.kind === 'thing' && l.from.instanceId === t.instanceId) ||
            (l.to.kind === 'thing' && l.to.instanceId === t.instanceId),
        ),
    )
    if (unlinkedDoll && links.length < 3) {
      const anchorSurface: RoomSurfaceId = unlinkedDoll.placement.surfaceId.includes('left') ? 'hook-left' : 'hook-right'
      if (
        canAddRoomLink(
          links,
          { kind: 'thing', instanceId: unlinkedDoll.instanceId, socket: 'side' },
          { kind: 'anchor', surfaceId: anchorSurface, u: 0.5 },
        )
      ) {
        candidates.push({
          kind: 'tie_thread',
          targetId: unlinkedDoll.instanceId,
          targetSurface: anchorSurface,
          targetU: 0.5,
          score: 1.35 + habits.tidying * 0.6 + rng.range(0, 0.4),
          duration: 5.0,
        })
      }
    }
  }

  // 7. Gentle stroll / patrol around the apothecary shelves
  if (!onCooldown('patrol')) {
    const patrolSurfaces: RoomSurfaceId[] = ['desk', 'shelf-left', 'shelf-right']
    const nextSurface = rng.pick(patrolSurfaces)
    candidates.push({
      kind: 'patrol',
      targetSurface: nextSurface,
      targetU: rng.range(0.18, 0.82),
      score: 1.2 + maomao.energy * 0.5 + rng.range(0, 0.45),
      duration: 4.5,
    })
  }

  candidates.sort((a, b) => b.score - a.score)
  // Sample smoothly among top 2 close candidates so behavior never feels robotic
  if (candidates.length >= 2 && candidates[0].score - candidates[1].score < 0.35 && rng.next() < 0.38) {
    return candidates[1]
  }
  return candidates[0]
}

function moveMaomaoToward(
  maomao: MaomaoState,
  targetSurface: RoomSurfaceId,
  targetX: number,
  dt: number,
  reducedMotion: boolean,
): boolean {
  const spec = APOTHECARY_SURFACES[targetSurface] ?? APOTHECARY_SURFACES.desk
  const clampedX = clamp(targetX, spec.x1 + 24, spec.x2 - 24)

  // Instant gentle transition if changing elevation (shelf <-> desk) when horizontally near shelf edge
  if (maomao.surfaceId !== targetSurface) {
    const targetY = spec.y
    const transitionX = clamp(clampedX, spec.x1 + 28, spec.x2 - 28)
    const dx = transitionX - maomao.x
    const speed = reducedMotion ? 180 : 230
    if (Math.abs(dx) > 48) {
      maomao.facing = dx >= 0 ? 1 : -1
      maomao.vx = maomao.facing * speed
      maomao.x += maomao.vx * dt
      maomao.phase = maomao.holdingId ? 'carry' : 'walk'
      return false
    }
    // Hop onto the target surface cleanly
    maomao.surfaceId = targetSurface
    maomao.y = targetY
    maomao.x = transitionX
    maomao.squash = 0.18
  }

  const dx = clampedX - maomao.x
  if (Math.abs(dx) <= 14) {
    maomao.x = clampedX
    maomao.vx = 0
    return true
  }
  const speed = reducedMotion ? 160 : maomao.holdingId ? 175 : 225
  maomao.facing = dx >= 0 ? 1 : -1
  maomao.vx = maomao.facing * speed
  maomao.x = clamp(maomao.x + maomao.vx * dt, spec.x1 + 22, spec.x2 - 22)
  maomao.y = spec.y
  maomao.phase = maomao.holdingId ? 'carry' : 'walk'
  return false
}

export function stepMaomaoBrain(params: {
  dt: number
  simTime: number
  maomao: MaomaoState
  things: readonly RoomThing[]
  bodies: ReadonlyMap<string, DynamicBodyState>
  shadows: readonly ProjectedShadow[]
  links: readonly RoomLink[]
  craft: CraftRuntimeState | null
  loosePapers: readonly LoosePaper[]
  playerHeldId: string | null
  habits: RoomHabits
  events: readonly RoomPerceptionEvent[]
  rng: SeededRng
  reducedMotion: boolean
  callbacks: MaomaoActionCallbacks
}): void {
  const {
    dt,
    simTime,
    maomao,
    things,
    bodies,
    shadows,
    links,
    craft,
    loosePapers,
    playerHeldId,
    habits,
    events,
    rng,
    reducedMotion,
    callbacks,
  } = params

  maomao.animTime += dt
  maomao.squash *= Math.exp(-dt * 9)
  if (maomao.speech && simTime >= maomao.speechUntil) {
    maomao.speech = ''
  }

  // React to salient perception events immediately (without stealing player's hand)
  for (const ev of events) {
    if (ev.type === 'shadow_appeared') {
      habits.shadowPlay = clamp(habits.shadowPlay + 0.04, 0, 1)
      maomao.rememberedShadow = { casterId: ev.casterId, curtainSide: ev.curtainSide, at: simTime }
      if (!maomao.holdingId && maomao.phase === 'idle') {
        callbacks.onSay('咦，帘子上的影子亮起来了。', 2.2)
        maomao.goal = null // re-evaluate promptly to interact with the new shadow
      }
    } else if (ev.type === 'shadow_vanished' && ev.reason === 'lamp_off') {
      if (!maomao.holdingId) {
        callbacks.onSay('灯灭了，影子也藏起来了……', 2.1)
        if (maomao.goal?.kind === 'watch_shadow' || maomao.goal?.kind === 'peek_curtain') {
          maomao.goal = null
          maomao.peekSide = null
          maomao.peekAmount = 0
        }
      }
    } else if (ev.type === 'wind_gust' && ev.strength > 0.55) {
      habits.windPlay = clamp(habits.windPlay + 0.03, 0, 1)
    }
  }

  // Carry synchronization: if holding an object, position its body smoothly in Maomao's hands
  if (maomao.holdingId) {
    const heldThing = things.find(t => t.instanceId === maomao.holdingId)
    const heldBody = bodies.get(maomao.holdingId)
    if (!heldThing || !heldBody || heldThing.locked || maomao.holdingId === playerHeldId) {
      // Safety guard: never hold a missing, locked, or player-owned item
      maomao.holdingId = null
      maomao.goal = null
    } else {
      heldBody.x = maomao.x + maomao.facing * 26
      heldBody.y = maomao.y - 54
    }
  }

  // Wait out brief surprise after player snatches an object
  if (simTime < maomao.interruptedUntil) {
    maomao.phase = 'surprised'
    maomao.vx = 0
    maomao.peekSide = null
    maomao.peekAmount *= Math.exp(-dt * 8)
    return
  }

  // Expire finished or invalid goals
  if (maomao.goal && simTime >= maomao.goal.expiresAt) {
    if (maomao.holdingId && maomao.goal.targetSurface) {
      callbacks.onPlaceBorrowedThing(maomao.holdingId, maomao.goal.targetSurface, maomao.goal.targetU ?? 0.5)
      maomao.holdingId = null
    }
    maomao.goal = null
    maomao.reachingId = null
    maomao.reachProgress = 0
    maomao.peekSide = null
    maomao.peekAmount = 0
  }

  // Pick a new emergent goal when idle
  if (!maomao.goal) {
    const picked = chooseNextGoal({
      maomao,
      simTime,
      things,
      bodies,
      shadows,
      links,
      craft,
      loosePapers,
      playerHeldId,
      habits,
      rng,
    })
    maomao.goal = {
      kind: picked.kind,
      targetId: picked.targetId,
      targetSurface: picked.targetSurface,
      targetU: picked.targetU,
      side: picked.side,
      startedAt: simTime,
      expiresAt: simTime + picked.duration,
    }
    maomao.reachingId = null
    maomao.reachProgress = 0
  }

  const goal = maomao.goal
  if (!goal) return

  switch (goal.kind) {
    case 'rest': {
      maomao.vx = 0
      maomao.phase = 'idle'
      maomao.energy = clamp(maomao.energy + dt * 0.08, 0, 1)
      maomao.peekSide = null
      maomao.peekAmount *= Math.exp(-dt * 8)
      return
    }

    case 'patrol': {
      const surface = goal.targetSurface ?? 'desk'
      const spec = APOTHECARY_SURFACES[surface]
      const targetX = spec.x1 + (spec.x2 - spec.x1) * (goal.targetU ?? 0.5)
      const arrived = moveMaomaoToward(maomao, surface, targetX, dt, reducedMotion)
      maomao.energy = clamp(maomao.energy - dt * 0.02, 0.1, 1)
      if (arrived) {
        maomao.phase = 'idle'
        maomao.cooldowns.patrol = simTime + 5
        maomao.goal = null
      }
      return
    }

    case 'watch_shadow': {
      const side = goal.side ?? 'left'
      const curtain = APOTHECARY_CURTAINS[side]
      const watchX = side === 'left' ? curtain.closedInnerX + 90 : curtain.closedInnerX - 90
      const arrived = moveMaomaoToward(maomao, 'desk', watchX, dt, reducedMotion)
      if (arrived) {
        maomao.facing = side === 'left' ? -1 : 1
        maomao.phase = 'idle'
        if (simTime - goal.startedAt < 1.2 && !maomao.speech) {
          callbacks.onSay('这影子倒像真的一样。', 2.0)
        }
      }
      return
    }

    case 'peek_curtain': {
      const side = goal.side ?? 'left'
      const shelf: RoomSurfaceId = side === 'left' ? 'shelf-left' : 'shelf-right'
      const spec = APOTHECARY_SURFACES[shelf]
      const hideX = side === 'left' ? spec.x1 + 42 : spec.x2 - 42
      const arrived = moveMaomaoToward(maomao, shelf, hideX, dt, reducedMotion)
      if (arrived) {
        maomao.facing = side === 'left' ? 1 : -1
        maomao.phase = 'peek'
        maomao.peekSide = side
        maomao.peekAmount = clamp(maomao.peekAmount + dt * 2.4, 0, 1)
        habits.curtainHide = clamp(habits.curtainHide + dt * 0.02, 0, 1)
        habits.lastNook = side
        if (simTime - goal.startedAt > 0.9 && !maomao.speech) {
          callbacks.onSay('猜猜帘子后头是谁的影子？', 2.2)
        }
      }
      maomao.cooldowns.peek_curtain = simTime + 9
      return
    }

    case 'nudge_doll': {
      const doll = things.find(t => t.instanceId === goal.targetId)
      const body = doll ? bodies.get(doll.instanceId) : undefined
      if (!doll || !body || doll.instanceId === playerHeldId) {
        maomao.goal = null
        maomao.reachingId = null
        return
      }
      const approach = walkableApproachForPoint(body.x, body.y)
      const arrived = moveMaomaoToward(maomao, approach.surfaceId, approach.targetX, dt, reducedMotion)
      if (!arrived) return

      maomao.facing = body.x >= maomao.x ? 1 : -1
      maomao.phase = 'reach'
      maomao.reachingId = doll.instanceId
      maomao.reachProgress += dt
      if (maomao.reachProgress >= 0.45) {
        const dir = maomao.facing
        callbacks.onNudgeDoll(doll.instanceId, dir * 2.6)
        callbacks.onSay('点个头吧。', 1.8)
        habits.shadowPlay = clamp(habits.shadowPlay + 0.06, 0, 1)
        maomao.reachingId = null
        maomao.reachProgress = 0
        maomao.phase = 'act'
        maomao.squash = 0.16
        maomao.cooldowns.nudge_doll = simTime + 5.5
        maomao.goal = null
      }
      return
    }

    case 'spin_windmill': {
      const mill = things.find(t => t.instanceId === goal.targetId)
      const body = mill ? bodies.get(mill.instanceId) : undefined
      if (!mill || !body || mill.instanceId === playerHeldId) {
        maomao.goal = null
        maomao.reachingId = null
        return
      }
      const approach = walkableApproachForPoint(body.x, body.y)
      const arrived = moveMaomaoToward(maomao, approach.surfaceId, approach.targetX, dt, reducedMotion)
      if (!arrived) return

      maomao.facing = body.x >= maomao.x ? 1 : -1
      maomao.phase = 'reach'
      maomao.reachingId = mill.instanceId
      maomao.reachProgress += dt
      if (maomao.reachProgress >= 0.42) {
        const dir: 1 | -1 = body.x > ROOM_WORLD_WIDTH * 0.5 ? -1 : 1
        callbacks.onSpinWindmill(mill.instanceId, dir)
        callbacks.onSay('借点风来！', 1.8)
        habits.windPlay = clamp(habits.windPlay + 0.06, 0, 1)
        maomao.reachingId = null
        maomao.reachProgress = 0
        maomao.phase = 'act'
        maomao.squash = 0.15
        maomao.cooldowns.spin_windmill = simTime + 6.5
        maomao.goal = null
      }
      return
    }

    case 'borrow_lamp': {
      const lamp = things.find(t => t.instanceId === goal.targetId)
      const body = lamp ? bodies.get(lamp.instanceId) : undefined
      if (!lamp || !body || lamp.locked || lamp.instanceId === playerHeldId || !lamp.lit) {
        if (maomao.holdingId === goal.targetId) maomao.holdingId = null
        maomao.reachingId = null
        maomao.goal = null
        return
      }
      if (maomao.holdingId !== lamp.instanceId) {
        const approach = walkableApproachForPoint(body.x, body.y)
        const arrived = moveMaomaoToward(maomao, approach.surfaceId, approach.targetX, dt, reducedMotion)
        if (!arrived) return
        maomao.facing = body.x >= maomao.x ? 1 : -1
        maomao.phase = 'reach'
        maomao.reachingId = lamp.instanceId
        maomao.reachProgress += dt
        if (maomao.reachProgress >= 0.52) {
          maomao.holdingId = lamp.instanceId
          maomao.reachingId = null
          maomao.reachProgress = 0
          callbacks.onSay('借这盏灯照一下……', 1.9)
        }
        return
      }
      const destSurface = goal.targetSurface ?? 'shelf-left'
      const destSpec = APOTHECARY_SURFACES[destSurface]
      const destU = goal.targetU ?? 0.85
      const destX = destSpec.x1 + (destSpec.x2 - destSpec.x1) * destU
      const arrived = moveMaomaoToward(maomao, destSurface, destX, dt, reducedMotion)
      if (arrived) {
        callbacks.onPlaceBorrowedThing(lamp.instanceId, destSurface, destU)
        maomao.holdingId = null
        maomao.phase = 'act'
        maomao.squash = 0.14
        maomao.cooldowns.borrow_lamp = simTime + 14
        maomao.goal = null
      }
      return
    }

    case 'tie_thread': {
      const doll = things.find(t => t.instanceId === goal.targetId)
      const body = doll ? bodies.get(doll.instanceId) : undefined
      if (!doll || !body || doll.locked || doll.instanceId === playerHeldId) {
        maomao.reachingId = null
        maomao.goal = null
        return
      }
      const approach = walkableApproachForPoint(body.x, body.y)
      const arrived = moveMaomaoToward(maomao, approach.surfaceId, approach.targetX, dt, reducedMotion)
      if (!arrived) return
      maomao.facing = body.x >= maomao.x ? 1 : -1
      maomao.phase = 'reach'
      maomao.reachingId = doll.instanceId
      maomao.reachProgress += dt
      if (maomao.reachProgress >= 0.55) {
        callbacks.onTieThread(doll.instanceId, goal.targetSurface ?? 'hook-left', goal.targetU ?? 0.5)
        callbacks.onSay('系根红线，省得它乱晃。', 2.0)
        maomao.reachingId = null
        maomao.reachProgress = 0
        maomao.cooldowns.tie_thread = simTime + 16
        maomao.goal = null
      }
      return
    }

    case 'craft_work': {
      if (!craft || !craft.active) {
        maomao.goal = null
        return
      }
      const standX = clamp(craft.matX + (maomao.x < craft.matX ? -68 : 68), 110, ROOM_WORLD_WIDTH - 110)
      const arrived = moveMaomaoToward(maomao, 'desk', standX, dt, reducedMotion)
      if (!arrived) return
      maomao.facing = craft.matX >= maomao.x ? 1 : -1
      maomao.phase = 'act'
      callbacks.onWorkCraftMat(dt)
      return
    }

    case 'chase_paper': {
      const paper = loosePapers.find(p => p.id === goal.targetId)
      if (!paper) {
        maomao.goal = null
        return
      }
      const arrived = moveMaomaoToward(maomao, 'desk', paper.x, dt, reducedMotion)
      if (arrived && Math.abs(paper.y - (maomao.y - 36)) < 90) {
        callbacks.onCatchPaper(paper.id)
        callbacks.onSay('抓住了，药方纸可不能乱飞。', 2.0)
        maomao.squash = 0.2
        maomao.cooldowns.chase_paper = simTime + 5
        maomao.goal = null
      }
      return
    }
  }
}

export function getThingRestPosition(thing: RoomThing): { x: number; y: number } {
  const pt = surfacePoint(thing.placement)
  return { x: pt.bodyX, y: pt.bodyY }
}
