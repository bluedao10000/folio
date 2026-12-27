import {
  APOTHECARY_SURFACES,
  ROOM_FLOOR_Y,
  ROOM_WORLD_WIDTH,
  clamp,
  createStarterRoomSnapshot,
  resolveDropPlacement,
  spreadUOnSurface,
  surfacePoint,
} from '../content/apothecary'
import {
  MAX_ROOM_THINGS,
  cloneSnapshot,
  describeRoomThing,
  thingKindLabel,
  type ButterflyState,
  type CraftBitRuntime,
  type CraftRuntimeState,
  type DynamicBodyState,
  type LoosePaper,
  type MaomaoState,
  type PaperSwallow,
  type ProjectedShadow,
  type RoomCommitPayload,
  type RoomDebugSnapshot,
  type RoomLinkEndpoint,
  type RoomPerceptionEvent,
  type RoomSnapshot,
  type RoomSurfaceId,
  type RoomThing,
  type RoomThingKind,
  type SeedTrayState,
} from '../types'
import {
  SeededRng,
  createInitialMaomaoState,
  detectShadowEvents,
  notifyMaomaoSnatched,
  stepMaomaoBrain,
} from './maomao-brain'
import {
  canAddRoomLink,
  computeProjectedShadows,
  createDynamicBody,
  resolveEndpointWorldPos,
  stepRoomPhysics,
} from './physics'
import {
  applyRevisitIfEligible,
  recordRoomTrace,
  type RevisitOutcome,
} from './store-engine'

export type RoomEngineCallbacks = {
  onCommit?: (payload: RoomCommitPayload) => void
  onSound?: (kind: 'chime' | 'whoosh' | 'paper' | 'knot' | 'spark' | 'pop') => void
  onToast?: (message: string) => void
}

export type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  life: number
  maxLife: number
  color: string
}

export class ApothecaryRoomEngine {
  private snapshot: RoomSnapshot
  private bodies = new Map<string, DynamicBodyState>()
  private shadows: ProjectedShadow[] = []
  private maomao: MaomaoState = createInitialMaomaoState()
  private craft: CraftRuntimeState | null = null
  private loosePapers: LoosePaper[] = []
  private swallows: PaperSwallow[] = []
  private particles: Particle[] = []
  private recentEvents: RoomPerceptionEvent[] = []
  private butterfly: ButterflyState
  private seedTray: SeedTrayState
  private rng: SeededRng
  private simTime = 0
  private opSeq = 0
  private reducedMotion: boolean
  private playerHeldId: string | null = null
  private playerDragOrigin: { x: number; y: number } | null = null
  private playerHeldBitKind: RoomThingKind | null = null
  private callbacks: RoomEngineCallbacks
  private clock: () => number

  constructor(options: {
    snapshot?: RoomSnapshot
    assetKey: string
    seed?: number
    reducedMotion?: boolean
    now?: () => number
    callbacks?: RoomEngineCallbacks
  }) {
    this.clock = options.now ?? (() => Date.now())
    this.rng = new SeededRng(options.seed ?? 20261227)
    this.reducedMotion = Boolean(options.reducedMotion)
    this.callbacks = options.callbacks ?? {}
    this.snapshot = options.snapshot
      ? cloneSnapshot(options.snapshot)
      : createStarterRoomSnapshot(options.assetKey, this.clock())

    this.butterfly = {
      x: 780,
      y: 250,
      vx: 0,
      vy: 0,
      targetX: 460,
      targetY: 230,
      wingPhase: 0,
      perchedThingId: null,
      luredToMat: false,
    }
    this.seedTray = {
      trayX: 930,
      traySurface: 'desk',
      soft: true,
      seedX: 930,
      seedY: ROOM_FLOOR_Y - 26,
      seedVx: 0,
      seedVy: 0,
      bloomed: true,
      bloomCount: 0,
    }

    this.syncBodiesFromSnapshot()
    if (this.snapshot.craft?.active) {
      this.restoreCraftRuntime(this.snapshot.craft)
    }
    this.shadows = computeProjectedShadows(
      this.snapshot.things,
      this.bodies,
      this.snapshot.curtains,
      this.playerHeldId,
    )
  }

  private nextOpId(prefix: string): string {
    this.opSeq += 1
    return `${prefix}-${this.clock().toString(36)}-${this.opSeq}`
  }

  private syncBodiesFromSnapshot(): void {
    const keep = new Set<string>()
    for (const thing of this.snapshot.things) {
      keep.add(thing.instanceId)
      const existing = this.bodies.get(thing.instanceId)
      if (!existing) {
        this.bodies.set(thing.instanceId, createDynamicBody(thing))
      } else if (thing.instanceId !== this.playerHeldId && thing.instanceId !== this.maomao.holdingId) {
        const pt = surfacePoint(thing.placement)
        existing.x = pt.bodyX
        existing.y = pt.bodyY
      }
    }
    for (const id of Array.from(this.bodies.keys())) {
      if (!keep.has(id)) this.bodies.delete(id)
    }
  }

  private commit(reason: RoomCommitPayload['reason'], customOpId?: string): void {
    const baseRevision = this.snapshot.revision
    const opId = customOpId ?? this.nextOpId(reason)
    this.snapshot.revision = baseRevision + 1
    this.snapshot.lastOpId = opId
    this.snapshot.updatedAt = this.clock()
    this.snapshot.craft = this.craft
      ? {
          active: this.craft.active,
          want: this.craft.want,
          order: [...this.craft.order],
          helped: this.craft.helped,
          wings: this.craft.wings,
          pranked: this.craft.pranked,
          craftId: this.craft.craftId,
        }
      : null
    this.callbacks.onCommit?.({
      opId,
      baseRevision,
      reason,
      snapshot: cloneSnapshot(this.snapshot),
    })
  }

  private burst(x: number, y: number, count: number, color: string, speed = 130): void {
    if (this.reducedMotion) return
    for (let i = 0; i < count; i++) {
      const a = this.rng.range(0, Math.PI * 2)
      const v = this.rng.range(24, speed)
      const maxLife = this.rng.range(0.35, 0.85)
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 45,
        radius: this.rng.range(2, 5.2),
        life: maxLife,
        maxLife,
        color,
      })
    }
    if (this.particles.length > 100) {
      this.particles.splice(0, this.particles.length - 100)
    }
  }

  // ---- External state accessors ----

  getSnapshot(): RoomSnapshot {
    return cloneSnapshot(this.snapshot)
  }

  replaceSnapshot(next: RoomSnapshot): void {
    this.snapshot = cloneSnapshot(next)
    this.playerHeldId = null
    this.playerHeldBitKind = null
    this.maomao.holdingId = null
    this.maomao.reachingId = null
    this.syncBodiesFromSnapshot()
    if (this.snapshot.craft?.active) {
      this.restoreCraftRuntime(this.snapshot.craft)
    } else {
      this.craft = null
    }
    this.shadows = computeProjectedShadows(
      this.snapshot.things,
      this.bodies,
      this.snapshot.curtains,
      this.playerHeldId,
    )
  }

  setReducedMotion(value: boolean): void {
    this.reducedMotion = value
  }

  getSimTime(): number {
    return this.simTime
  }

  getBodies(): ReadonlyMap<string, DynamicBodyState> {
    return this.bodies
  }

  getShadows(): readonly ProjectedShadow[] {
    return this.shadows
  }

  getMaomao(): Readonly<MaomaoState> {
    return this.maomao
  }

  getCraft(): Readonly<CraftRuntimeState> | null {
    return this.craft
  }

  getLoosePapers(): readonly LoosePaper[] {
    return this.loosePapers
  }

  getSwallows(): readonly PaperSwallow[] {
    return this.swallows
  }

  getParticles(): readonly Particle[] {
    return this.particles
  }

  getButterfly(): Readonly<ButterflyState> {
    return this.butterfly
  }

  getSeedTray(): Readonly<SeedTrayState> {
    return this.seedTray
  }

  getPlayerHeldId(): string | null {
    return this.playerHeldId
  }

  getPlayerHeldBitKind(): RoomThingKind | null {
    return this.playerHeldBitKind
  }

  getDebugSnapshot(): RoomDebugSnapshot {
    const activeWindSources = this.snapshot.things
      .filter(t => t.kind === 'windmill')
      .map(t => {
        const b = this.bodies.get(t.instanceId)
        return {
          id: t.instanceId,
          spinVel: b?.spinVel ?? 0,
          windStrength: b?.windStrength ?? 0,
        }
      })
      .filter(s => Math.abs(s.spinVel) > 0.05)

    return {
      simTime: this.simTime,
      revision: this.snapshot.revision,
      thingCount: this.snapshot.things.length,
      shadows: [...this.shadows],
      maomao: {
        x: Math.round(this.maomao.x),
        y: Math.round(this.maomao.y),
        phase: this.maomao.phase,
        goal: this.maomao.goal?.kind ?? null,
        holdingId: this.maomao.holdingId,
        reachingId: this.maomao.reachingId,
        speech: this.maomao.speech,
      },
      linksCount: this.snapshot.links.length,
      tracesCount: this.snapshot.traces.length,
      craftActive: Boolean(this.craft?.active),
      activeWindSources,
      recentEvents: this.recentEvents.slice(-12),
    }
  }

  // ---- Main deterministic simulation step ----

  step(rawDt: number): void {
    const dt = clamp(rawDt, 0.001, 0.05)
    this.simTime += dt

    const physics = stepRoomPhysics({
      dt,
      simTime: this.simTime,
      things: this.snapshot.things,
      bodies: this.bodies,
      links: this.snapshot.links,
      playerHeldId: this.playerHeldId,
      maomaoHeldId: this.maomao.holdingId,
      loosePapers: this.loosePapers,
      swallows: this.swallows,
      reducedMotion: this.reducedMotion,
    })

    // Remove cleanly overstretched links (never destroys objects)
    if (physics.detachedLinkIds.length > 0) {
      const removedSet = new Set(physics.detachedLinkIds)
      this.snapshot.links = this.snapshot.links.filter(l => !removedSet.has(l.linkId))
      this.callbacks.onSound?.('knot')
      this.commit('unlink')
    }

    // Gusts can lift loose medicinal paper from craft mat or desk!
    for (const gust of physics.windGusts) {
      if (gust.strength > 0.52 && this.loosePapers.length < 3 && this.rng.next() < dt * 0.9) {
        const millBody = this.bodies.get(gust.sourceId)
        if (millBody) {
          this.loosePapers.push({
            id: `paper-${Math.floor(this.simTime * 1000)}-${this.loosePapers.length}`,
            x: clamp(millBody.x + gust.dir * 38, 60, ROOM_WORLD_WIDTH - 60),
            y: clamp(millBody.y - 12, 160, ROOM_FLOOR_Y - 30),
            vx: gust.dir * this.rng.range(180, 310),
            vy: this.rng.range(-150, -60),
            angle: this.rng.range(-0.5, 0.5),
            vAngle: gust.dir * this.rng.range(2.2, 5.2),
            life: 6.5,
            causeId: gust.causeId,
          })
          this.callbacks.onSound?.('paper')
        }
      }
    }

    const nextShadows = computeProjectedShadows(
      this.snapshot.things,
      this.bodies,
      this.snapshot.curtains,
      this.playerHeldId,
    )
    const frameEvents: RoomPerceptionEvent[] = detectShadowEvents(
      this.shadows,
      nextShadows,
      this.snapshot.things,
    )
    for (const g of physics.windGusts) {
      frameEvents.push({ type: 'wind_gust', ...g })
    }
    for (const s of physics.swayingDolls) {
      frameEvents.push({ type: 'doll_swaying', ...s })
    }
    this.shadows = nextShadows

    this.stepCraftRuntime(dt, physics.windGusts)
    this.stepButterfly(dt)
    this.stepSeedTray(dt)
    this.stepParticles(dt)

    stepMaomaoBrain({
      dt,
      simTime: this.simTime,
      maomao: this.maomao,
      things: this.snapshot.things,
      bodies: this.bodies,
      shadows: this.shadows,
      links: this.snapshot.links,
      craft: this.craft,
      loosePapers: this.loosePapers,
      playerHeldId: this.playerHeldId,
      habits: this.snapshot.habits,
      events: frameEvents,
      rng: this.rng,
      reducedMotion: this.reducedMotion,
      callbacks: {
        onSpinWindmill: (windmillId, dir) => {
          this.spinWindmillInternal(windmillId, dir, 7.6, `maomao-spin-${Math.floor(this.simTime * 10)}`)
        },
        onNudgeDoll: (dollId, impulse) => {
          const body = this.bodies.get(dollId)
          if (body) {
            body.angVel += impulse
            this.burst(body.x, body.y, 6, '#ffdb8a', 85)
            this.callbacks.onSound?.('pop')
          }
        },
        onPlaceBorrowedThing: (thingId, surfaceId, u) => {
          const thing = this.snapshot.things.find(t => t.instanceId === thingId)
          if (!thing || thing.locked || thingId === this.playerHeldId) return
          const spec = APOTHECARY_SURFACES[surfaceId]
          const cleanU = spreadUOnSurface(spec, u, this.snapshot.things, thing.instanceId)
          thing.placement = {
            surfaceId,
            u: cleanU,
            support: spec.support,
            ...(spec.support === 'hanging' ? { hangLength: spec.defaultHangLength ?? 92 } : {}),
          }
          thing.updatedAt = this.clock()
          thing.version += 1
          const body = this.bodies.get(thing.instanceId)
          const pt = surfacePoint(thing.placement)
          if (body) {
            body.x = pt.bodyX
            body.y = pt.bodyY
          }
          if (thing.kind === 'lamp' && thing.lit) {
            recordRoomTrace(
              this.snapshot,
              {
                kind: 'lamp-ring',
                target: { kind: 'surface', surfaceId, u: cleanU },
                intensity: 0.35,
                createdAt: this.clock(),
              },
              this.nextOpId('trace'),
            )
          }
          this.commit('maomao')
        },
        onTieThread: (dollId, anchorSurface, u) => {
          const from: RoomLinkEndpoint = { kind: 'thing', instanceId: dollId, socket: 'side' }
          const to: RoomLinkEndpoint = { kind: 'anchor', surfaceId: anchorSurface, u }
          if (!canAddRoomLink(this.snapshot.links, from, to)) return
          const p1 = resolveEndpointWorldPos(from, this.snapshot.things, this.bodies)
          const p2 = resolveEndpointWorldPos(to, this.snapshot.things, this.bodies)
          const restLength = p1 && p2 ? clamp(Math.hypot(p2.x - p1.x, p2.y - p1.y) * 1.08, 72, 260) : 140
          this.snapshot.links.push({
            linkId: this.nextOpId('link'),
            from,
            to,
            restLength,
            createdBy: 'maomao',
            createdAt: this.clock(),
          })
          this.callbacks.onSound?.('knot')
          this.commit('link')
        },
        onWorkCraftMat: (stepDt) => {
          this.advanceCraftByMaomao(stepDt)
        },
        onCatchPaper: (paperId) => {
          const idx = this.loosePapers.findIndex(p => p.id === paperId)
          if (idx >= 0) {
            const p = this.loosePapers[idx]
            this.burst(p.x, p.y, 7, '#ffdf9e', 90)
            this.loosePapers.splice(idx, 1)
            this.callbacks.onSound?.('paper')
          }
        },
        onSay: (text, duration = 2.1) => {
          this.maomao.speech = text
          this.maomao.speechUntil = this.simTime + duration
        },
      },
    })

    if (frameEvents.length > 0) {
      this.recentEvents.push(...frameEvents)
      if (this.recentEvents.length > 36) {
        this.recentEvents.splice(0, this.recentEvents.length - 36)
      }
    }
  }

  // ---- Player direct manipulation (Player ALWAYS wins hand priority!) ----

  grabThing(instanceId: string): boolean {
    const thing = this.snapshot.things.find(t => t.instanceId === instanceId)
    const body = this.bodies.get(instanceId)
    if (!thing || !body) return false

    // Strict hand priority: snatch immediately from Maomao if she was reaching or carrying it!
    const snatchEvent = notifyMaomaoSnatched(this.maomao, instanceId, this.simTime, this.snapshot.habits)
    if (snatchEvent) {
      this.recentEvents.push(snatchEvent)
    }

    this.playerHeldId = instanceId
    this.playerDragOrigin = { x: body.x, y: body.y }
    body.angVel = 0
    return true
  }

  dragThing(x: number, y: number): void {
    if (!this.playerHeldId) return
    const body = this.bodies.get(this.playerHeldId)
    if (!body) return
    body.x = clamp(x, 42, ROOM_WORLD_WIDTH - 42)
    body.y = clamp(y, 84, ROOM_FLOOR_Y - 12)
    // Recompute shadows immediately so dragging lamp or doll scales shadow live on the curtain!
    this.shadows = computeProjectedShadows(
      this.snapshot.things,
      this.bodies,
      this.snapshot.curtains,
      this.playerHeldId,
    )
  }

  dropThing(x: number, y: number): RoomThing | null {
    const heldId = this.playerHeldId
    if (!heldId) return null
    const thing = this.snapshot.things.find(t => t.instanceId === heldId)
    const body = this.bodies.get(heldId)
    this.playerHeldId = null
    this.playerDragOrigin = null
    if (!thing || !body) return null

    const placement = resolveDropPlacement(x, y, thing.kind, this.snapshot.things, thing.instanceId)
    thing.placement = placement
    thing.updatedAt = this.clock()
    thing.version += 1

    const pt = surfacePoint(placement)
    body.x = pt.bodyX
    body.y = pt.bodyY
    body.angVel = placement.support === 'hanging' ? 1.15 : 0

    // Leave subtle surface wear trace when hanging a doll or placing a lit lamp
    if (thing.kind === 'lamp' && thing.lit) {
      recordRoomTrace(
        this.snapshot,
        {
          kind: 'lamp-ring',
          target: { kind: 'surface', surfaceId: placement.surfaceId, u: placement.u },
          intensity: 0.35,
          createdAt: this.clock(),
        },
        this.nextOpId('trace'),
      )
    } else if (placement.support === 'hanging') {
      recordRoomTrace(
        this.snapshot,
        {
          kind: 'hook-wear',
          target: { kind: 'surface', surfaceId: placement.surfaceId, u: placement.u },
          intensity: 0.3,
          createdAt: this.clock(),
        },
        this.nextOpId('trace'),
      )
    }

    this.shadows = computeProjectedShadows(
      this.snapshot.things,
      this.bodies,
      this.snapshot.curtains,
      null,
    )
    this.callbacks.onSound?.('pop')
    this.commit('place')
    return thing
  }

  cancelDrag(): void {
    const heldId = this.playerHeldId
    if (heldId) {
      const thing = this.snapshot.things.find(t => t.instanceId === heldId)
      const body = this.bodies.get(heldId)
      if (thing && body) {
        const pt = surfacePoint(thing.placement)
        body.x = pt.bodyX
        body.y = pt.bodyY
      }
      this.playerHeldId = null
      this.playerDragOrigin = null
      this.shadows = computeProjectedShadows(
        this.snapshot.things,
        this.bodies,
        this.snapshot.curtains,
        null,
      )
    }
    if (this.playerHeldBitKind && this.craft) {
      const bit = this.craft.bits.find(b => b.kind === this.playerHeldBitKind)
      if (bit) {
        bit.heldBy = 'none'
        bit.y = ROOM_FLOOR_Y - 22
      }
      this.playerHeldBitKind = null
    }
  }

  /** Functional tap/click interaction on a placed object (distinct from dragging to relocate). */
  interactThing(instanceId: string, dirHint?: 1 | -1): boolean {
    const thing = this.snapshot.things.find(t => t.instanceId === instanceId)
    const body = this.bodies.get(instanceId)
    if (!thing || !body) return false

    if (thing.kind === 'lamp') {
      thing.lit = !thing.lit
      thing.updatedAt = this.clock()
      thing.version += 1
      this.burst(body.x, body.y - 6, thing.lit ? 11 : 4, thing.lit ? '#f4ff78' : '#a7b6a8', 95)
      this.callbacks.onSound?.('chime')
      if (thing.lit && thing.wings) {
        this.butterfly.targetX = body.x
        this.butterfly.targetY = body.y - 44
      }
      this.shadows = computeProjectedShadows(
        this.snapshot.things,
        this.bodies,
        this.snapshot.curtains,
        this.playerHeldId,
      )
      this.commit('toggle')
      return true
    }

    if (thing.kind === 'windmill') {
      const dir: 1 | -1 = dirHint ?? (body.x > ROOM_WORLD_WIDTH * 0.5 ? -1 : 1)
      thing.facing = dir
      this.spinWindmillInternal(instanceId, dir, 9.4, this.nextOpId('wind'))
      this.triggerCharmTrim(thing, body)
      return true
    }

    if (thing.kind === 'doll') {
      const impulse = (dirHint ?? (this.rng.next() > 0.5 ? 1 : -1)) * 3.1
      if (thing.placement.support === 'hanging') {
        body.angVel += impulse
      } else {
        body.angVel += impulse * 0.45
        body.ribbonFlutter = Math.max(body.ribbonFlutter, 1.35)
      }
      this.burst(body.x, body.y - 8, 8, '#ffcf7d', 90)
      this.callbacks.onSound?.('pop')
      this.triggerCharmTrim(thing, body)
      return true
    }
    return false
  }

  private spinWindmillInternal(windmillId: string, dir: 1 | -1, speed: number, causeId: string): void {
    const thing = this.snapshot.things.find(t => t.instanceId === windmillId)
    const body = this.bodies.get(windmillId)
    if (!thing || !body) return
    body.spinVel = dir * speed
    body.windDir = dir
    body.lastWindCauseId = causeId
    body.lastWindDepth = 0
    this.callbacks.onSound?.('whoosh')
    this.burst(body.x, body.y, 8, '#ffdfb0', 110)

    // Launch a folded paper swallow on a strong flick!
    if (!this.reducedMotion && this.swallows.length < 2) {
      this.swallows.push({
        id: `swallow-${Math.floor(this.simTime * 1000)}`,
        x: body.x + dir * 24,
        y: body.y - 16,
        vx: dir * 235,
        vy: -32,
        angle: 0,
        life: 4.5,
      })
    }
  }

  private triggerCharmTrim(thing: RoomThing, body: DynamicBodyState): void {
    if (thing.trim === 'lamp') {
      body.sparksUntil = this.simTime + 4.5
      this.callbacks.onSound?.('spark')
    } else if (thing.trim === 'windmill' && !this.reducedMotion && this.swallows.length < 2) {
      this.swallows.push({
        id: `trim-swallow-${Math.floor(this.simTime * 1000)}`,
        x: body.x,
        y: body.y - 14,
        vx: thing.facing * 200,
        vy: -24,
        angle: 0,
        life: 3.8,
      })
    }
    if (thing.wings) {
      this.butterfly.targetX = body.x
      this.butterfly.targetY = body.y - 38
    }
  }

  toggleLock(instanceId: string): boolean {
    const thing = this.snapshot.things.find(t => t.instanceId === instanceId)
    if (!thing) return false
    thing.locked = !thing.locked
    thing.updatedAt = this.clock()
    thing.version += 1
    if (thing.locked && (this.maomao.holdingId === instanceId || this.maomao.reachingId === instanceId)) {
      notifyMaomaoSnatched(this.maomao, instanceId, this.simTime, this.snapshot.habits)
    }
    this.callbacks.onSound?.('knot')
    this.commit('lock')
    return thing.locked
  }

  placeThingOnSurface(instanceId: string, surfaceId: RoomSurfaceId, u = 0.5): boolean {
    const thing = this.snapshot.things.find(t => t.instanceId === instanceId)
    if (!thing) return false
    const spec = APOTHECARY_SURFACES[surfaceId]
    if (!spec) return false
    notifyMaomaoSnatched(this.maomao, instanceId, this.simTime, this.snapshot.habits)
    const cleanU = spreadUOnSurface(spec, u, this.snapshot.things, instanceId)
    thing.placement = {
      surfaceId,
      u: cleanU,
      support: spec.support,
      ...(spec.support === 'hanging' ? { hangLength: spec.defaultHangLength ?? 92 } : {}),
    }
    thing.updatedAt = this.clock()
    thing.version += 1
    const pt = surfacePoint(thing.placement)
    const body = this.bodies.get(instanceId)
    if (body) {
      body.x = pt.bodyX
      body.y = pt.bodyY
      body.angVel = spec.support === 'hanging' ? 0.9 : 0
    }
    this.shadows = computeProjectedShadows(
      this.snapshot.things,
      this.bodies,
      this.snapshot.curtains,
      this.playerHeldId,
    )
    this.callbacks.onSound?.('pop')
    this.commit('place')
    return true
  }

  connectLink(from: RoomLinkEndpoint, to: RoomLinkEndpoint): boolean {
    if (!canAddRoomLink(this.snapshot.links, from, to)) return false
    const p1 = resolveEndpointWorldPos(from, this.snapshot.things, this.bodies)
    const p2 = resolveEndpointWorldPos(to, this.snapshot.things, this.bodies)
    const restLength = p1 && p2 ? clamp(Math.hypot(p2.x - p1.x, p2.y - p1.y) * 1.08, 72, 280) : 140
    this.snapshot.links.push({
      linkId: this.nextOpId('link'),
      from,
      to,
      restLength,
      createdBy: 'player',
      createdAt: this.clock(),
    })
    this.callbacks.onSound?.('knot')
    this.commit('link')
    return true
  }

  disconnectLinksForThing(instanceId: string): number {
    const before = this.snapshot.links.length
    this.snapshot.links = this.snapshot.links.filter(
      l =>
        !(l.from.kind === 'thing' && l.from.instanceId === instanceId) &&
        !(l.to.kind === 'thing' && l.to.instanceId === instanceId),
    )
    const removed = before - this.snapshot.links.length
    if (removed > 0) {
      this.callbacks.onSound?.('knot')
      this.commit('unlink')
    }
    return removed
  }

  setCurtainOpen(side: 'left' | 'right', open: number): void {
    const clamped = clamp(open, 0, 1)
    if (side === 'left') {
      if (Math.abs(this.snapshot.curtains.leftOpen - clamped) < 0.01) return
      this.snapshot.curtains.leftOpen = clamped
    } else {
      if (Math.abs(this.snapshot.curtains.rightOpen - clamped) < 0.01) return
      this.snapshot.curtains.rightOpen = clamped
    }
    this.shadows = computeProjectedShadows(
      this.snapshot.things,
      this.bodies,
      this.snapshot.curtains,
      this.playerHeldId,
    )
    this.recentEvents.push({ type: 'curtain_moved', side, open: clamped })
    this.commit('curtain')
  }

  // ---- Interactive Craft Mat (adds a brand-new unique instanceId; NEVER overwrites old items!) ----

  startCraft(preferredWant?: RoomThingKind): boolean {
    if (this.craft?.active) return true
    if (this.snapshot.things.length >= MAX_ROOM_THINGS) {
      this.callbacks.onToast?.('药房里已经摆得满满当当啦，先玩玩手边的物件吧。')
      return false
    }
    const kinds: RoomThingKind[] = ['windmill', 'lamp', 'doll']
    const want = preferredWant ?? this.rng.pick(kinds)
    const craftId = this.nextOpId('craft')
    const matX = 590
    this.craft = {
      active: true,
      want,
      order: [],
      helped: false,
      wings: false,
      pranked: false,
      craftId,
      matX,
      matY: ROOM_FLOOR_Y,
      bits: [
        { kind: 'windmill', x: matX - 185, y: ROOM_FLOOR_Y - 22, vx: 0, vy: 0, placed: false, heldBy: 'none', aimedAtMat: false, banUntil: 0 },
        { kind: 'lamp', x: matX + 185, y: ROOM_FLOOR_Y - 22, vx: 0, vy: 0, placed: false, heldBy: 'none', aimedAtMat: false, banUntil: 0 },
        { kind: 'doll', x: matX - 96, y: ROOM_FLOOR_Y - 22, vx: 0, vy: 0, placed: false, heldBy: 'none', aimedAtMat: false, banUntil: 0 },
      ],
      workProgress: 0,
      working: false,
      focusKind: want,
      waitUntil: this.simTime + 0.35,
    }
    this.maomao.speech = `想做个新${thingKindLabel(want)}，搭把手？`
    this.maomao.speechUntil = this.simTime + 3.0
    this.recentEvents.push({ type: 'craft_ready', craftId })
    this.callbacks.onSound?.('pop')
    this.commit('craft')
    return true
  }

  private restoreCraftRuntime(saved: NonNullable<RoomSnapshot['craft']>): void {
    const matX = 590
    this.craft = {
      ...saved,
      matX,
      matY: ROOM_FLOOR_Y,
      bits: (['windmill', 'lamp', 'doll'] as RoomThingKind[]).map((kind, i) => ({
        kind,
        x: i === 0 ? matX - 185 : i === 1 ? matX + 185 : matX - 96,
        y: ROOM_FLOOR_Y - 22,
        vx: 0,
        vy: 0,
        placed: saved.order.includes(kind),
        heldBy: 'none',
        aimedAtMat: false,
        banUntil: 0,
      })),
      workProgress: 0,
      working: false,
      focusKind: saved.want,
      waitUntil: this.simTime + 0.5,
    }
  }

  passCraftBit(kind: RoomThingKind): boolean {
    if (!this.craft?.active) return false
    const bit = this.craft.bits.find(b => b.kind === kind && !b.placed)
    if (!bit) return false
    if (this.reducedMotion) {
      this.layCraftBitOnMat(bit, true)
      return true
    }
    bit.heldBy = 'none'
    bit.aimedAtMat = true
    const span = 0.44
    bit.vx = (this.craft.matX - bit.x) / span
    bit.vy = (this.craft.matY - 26 - bit.y) / span - 520 * span
    this.callbacks.onSound?.('pop')
    return true
  }

  grabCraftBit(kind: RoomThingKind): boolean {
    if (!this.craft?.active) return false
    const bit = this.craft.bits.find(b => b.kind === kind && !b.placed)
    if (!bit) return false
    if (bit.heldBy === 'maomao') {
      this.maomao.speech = '嗯？你也要挑这个？'
      this.maomao.speechUntil = this.simTime + 1.9
    }
    bit.heldBy = 'player'
    bit.aimedAtMat = false
    bit.vx = 0
    bit.vy = 0
    this.playerHeldBitKind = kind
    return true
  }

  dragCraftBit(x: number, y: number): void {
    if (!this.playerHeldBitKind || !this.craft?.active) return
    const bit = this.craft.bits.find(b => b.kind === this.playerHeldBitKind)
    if (!bit) return
    bit.x = clamp(x, 42, ROOM_WORLD_WIDTH - 42)
    bit.y = clamp(y, 120, ROOM_FLOOR_Y - 16)
    // Holding the firefly bead lures the butterfly straight toward it!
    if (bit.kind === 'lamp') {
      this.butterfly.targetX = bit.x
      this.butterfly.targetY = clamp(bit.y - 36, 120, ROOM_FLOOR_Y - 56)
      if (!this.craft.wings && Math.hypot(this.butterfly.x - this.craft.matX, this.butterfly.y - (ROOM_FLOOR_Y - 64)) < 85 && Math.abs(bit.x - this.craft.matX) < 76) {
        this.craft.wings = true
        this.butterfly.luredToMat = true
        this.burst(this.craft.matX, ROOM_FLOOR_Y - 52, 14, '#7bf5e7', 110)
        this.callbacks.onSound?.('spark')
        this.maomao.speech = '蝴蝶也来帮忙？给它绣双翅膀！'
        this.maomao.speechUntil = this.simTime + 2.5
        this.commit('craft')
      }
    }
  }

  dropCraftBit(x: number, y: number, vx = 0, vy = 0): void {
    const kind = this.playerHeldBitKind
    this.playerHeldBitKind = null
    if (!kind || !this.craft?.active) return
    const bit = this.craft.bits.find(b => b.kind === kind)
    if (!bit) return
    bit.heldBy = 'none'
    bit.x = clamp(x, 42, ROOM_WORLD_WIDTH - 42)
    bit.y = clamp(y, 120, ROOM_FLOOR_Y - 22)

    if (Math.abs(bit.x - this.craft.matX) < 74 && bit.y > ROOM_FLOOR_Y - 125) {
      this.layCraftBitOnMat(bit, true)
      return
    }
    // Tossing away playfully makes the finished craft slightly crooked!
    this.craft.pranked = true
    bit.vx = clamp(vx, -560, 560) || (bit.x < ROOM_WORLD_WIDTH * 0.5 ? 180 : -180)
    bit.vy = clamp(vy, -460, -120)
    bit.banUntil = this.simTime + 0.7
    this.maomao.speech = '喂，别把料子扔远啦！'
    this.maomao.speechUntil = this.simTime + 2.0
    this.callbacks.onSound?.('pop')
    this.commit('craft')
  }

  unpickCraftMat(): void {
    if (!this.craft?.active) return
    if (this.craft.order.length === 0) {
      // Closing an empty mat cleanly cancels it
      this.craft = null
      this.commit('craft')
      return
    }
    const popped = this.craft.order.pop()!
    const bit = this.craft.bits.find(b => b.kind === popped)
    if (bit) {
      bit.placed = false
      bit.x = this.craft.matX + (popped === 'windmill' ? -110 : 110)
      bit.y = ROOM_FLOOR_Y - 56
      bit.vx = popped === 'windmill' ? -160 : 160
      bit.vy = -240
    }
    this.craft.workProgress = 0
    this.craft.pranked = true
    this.maomao.speech = '线散了……换个搭法？'
    this.maomao.speechUntil = this.simTime + 2.0
    this.commit('craft')
  }

  private layCraftBitOnMat(bit: CraftBitRuntime, helped: boolean): void {
    if (!this.craft || bit.placed) return
    if (this.craft.order.length >= 2) {
      const old = this.craft.order.pop()!
      const oldBit = this.craft.bits.find(b => b.kind === old)
      if (oldBit) oldBit.placed = false
    }
    bit.placed = true
    bit.heldBy = 'none'
    bit.aimedAtMat = false
    bit.vx = 0
    bit.vy = 0
    this.craft.order.push(bit.kind)
    if (helped) this.craft.helped = true
    this.craft.workProgress = 0
    this.burst(this.craft.matX, ROOM_FLOOR_Y - 40, 8, '#ffe08a', 85)
    this.callbacks.onSound?.('chime')
    const first = this.craft.order[0]
    this.maomao.speech =
      this.craft.order.length === 1
        ? `先定好${thingKindLabel(first)}的架子！`
        : `再配个${thingKindLabel(bit.kind)}挂件，马上就好。`
    this.maomao.speechUntil = this.simTime + 2.2
    this.commit('craft')
  }

  private advanceCraftByMaomao(dt: number): void {
    const c = this.craft
    if (!c?.active || this.simTime < c.waitUntil) return
    if (c.order.length >= 2) {
      c.working = true
      c.workProgress += dt
      if (c.workProgress >= 1.8) {
        this.finishCraft()
      }
      return
    }
    // If player hasn't placed bits yet, Maomao gently picks one herself after waiting
    const available = c.bits.find(b => !b.placed && b.heldBy === 'none' && !b.aimedAtMat && this.simTime >= b.banUntil)
    if (available && this.simTime >= c.waitUntil + 1.6) {
      this.layCraftBitOnMat(available, false)
      c.waitUntil = this.simTime + 0.9
    }
  }

  /** Completes the active craft into a brand-new unique RoomThing (idempotent by craftId). */
  finishCraft(): RoomThing | null {
    const c = this.craft
    if (!c?.active || c.order.length < 2) return null
    const [kind, trim] = c.order
    // Idempotency check: never duplicate by craftId
    const existing = this.snapshot.things.find(t => t.craftId === c.craftId)
    if (existing) {
      this.craft = null
      return existing
    }
    const now = this.clock()
    const targetSurface: RoomSurfaceId =
      kind === 'doll'
        ? (this.snapshot.things.filter(t => t.placement.surfaceId === 'hook-left').length <= 1 ? 'hook-left' : 'hook-right')
        : kind === 'lamp'
          ? 'shelf-right'
          : 'desk'
    const spec = APOTHECARY_SURFACES[targetSurface]
    const u = spreadUOnSurface(spec, kind === 'windmill' ? 0.56 : 0.44, this.snapshot.things)

    const thing: RoomThing = {
      instanceId: `${kind}-${now.toString(36)}-${(this.opSeq + 1).toString(36)}`,
      kind,
      craftId: c.craftId,
      materials: [kind, trim],
      trim,
      crooked: c.pranked,
      wings: c.wings,
      crease: Number(this.rng.range(0.08, 0.42).toFixed(2)),
      helped: c.helped,
      lit: kind === 'lamp',
      facing: targetSurface.includes('right') ? -1 : 1,
      placement: {
        surfaceId: targetSurface,
        u,
        support: spec.support,
        ...(spec.support === 'hanging' ? { hangLength: spec.defaultHangLength ?? 92 } : {}),
      },
      locked: false,
      createdAt: now,
      updatedAt: now,
      version: 1,
    }

    this.snapshot.things.push(thing)
    const body = createDynamicBody(thing)
    if (kind === 'windmill') body.spinVel = 5.4
    if (thing.placement.support === 'hanging') body.angVel = 1.6
    this.bodies.set(thing.instanceId, body)

    recordRoomTrace(
      this.snapshot,
      {
        kind: 'craft-mark',
        target: { kind: 'thing', instanceId: thing.instanceId },
        intensity: c.helped ? 0.65 : 0.4,
        createdAt: now,
      },
      this.nextOpId('trace'),
    )
    this.snapshot.habits.crafting = clamp(this.snapshot.habits.crafting + 0.08, 0, 1)
    this.snapshot.habits.lastFavoriteKind = kind
    this.craft = null
    this.burst(body.x, body.y, 16, '#ffe27d', 135)
    this.callbacks.onSound?.('spark')
    this.maomao.speech = c.pranked
      ? `歪了一点……但这个${describeRoomThing(thing)}挺顺眼！`
      : `做好啦！把${describeRoomThing(thing)}摆上去咯。`
    this.maomao.speechUntil = this.simTime + 3.0
    this.shadows = computeProjectedShadows(
      this.snapshot.things,
      this.bodies,
      this.snapshot.curtains,
      this.playerHeldId,
    )
    this.commit('craft', c.craftId)
    return thing
  }

  private stepCraftRuntime(dt: number, windGusts: ReadonlyArray<{ dir: 1 | -1; strength: number }>): void {
    const c = this.craft
    if (!c?.active) return
    for (const bit of c.bits) {
      if (bit.placed || bit.heldBy === 'player') continue
      // Strong wind can blow the loose medicinal paper bit!
      if (bit.kind === 'windmill' && !bit.aimedAtMat && windGusts.length > 0 && bit.y >= ROOM_FLOOR_Y - 24) {
        const strong = windGusts.find(g => g.strength > 0.55)
        if (strong && this.simTime >= bit.banUntil) {
          bit.vx = strong.dir * 260
          bit.vy = -260
          bit.banUntil = this.simTime + 1.5
          this.maomao.speech = '药纸被风卷起来啦！'
          this.maomao.speechUntil = this.simTime + 1.8
        }
      }
      if (bit.y < ROOM_FLOOR_Y - 22 || Math.abs(bit.vx) > 2 || Math.abs(bit.vy) > 2) {
        bit.x += bit.vx * dt
        bit.y += bit.vy * dt + 520 * dt * dt
        bit.vy += 1040 * dt
        if (bit.x < 38 || bit.x > ROOM_WORLD_WIDTH - 38) {
          bit.x = clamp(bit.x, 38, ROOM_WORLD_WIDTH - 38)
          bit.vx *= -0.5
        }
        if (bit.y >= ROOM_FLOOR_Y - 22 && bit.vy > 0) {
          bit.y = ROOM_FLOOR_Y - 22
          if (bit.aimedAtMat && Math.abs(bit.x - c.matX) < 70) {
            this.layCraftBitOnMat(bit, true)
            continue
          }
          bit.aimedAtMat = false
          bit.vx *= 0.55
          bit.vy = Math.abs(bit.vy) > 150 ? -bit.vy * 0.3 : 0
        }
      }
    }
  }

  // ---- Ambient living details (butterfly & golden seed tray) ----

  private stepButterfly(dt: number): void {
    const bf = this.butterfly
    bf.wingPhase = (bf.wingPhase + dt * (this.reducedMotion ? 3 : 13)) % (Math.PI * 2)

    // Pick a warm target periodically (lit lamps attract the butterfly!)
    if (Math.hypot(bf.targetX - bf.x, bf.targetY - bf.y) < 28 && this.playerHeldBitKind !== 'lamp') {
      const litLamps = this.snapshot.things.filter(t => t.kind === 'lamp' && t.lit)
      if (litLamps.length > 0 && this.rng.next() < 0.6) {
        const lamp = this.rng.pick(litLamps)
        const lb = this.bodies.get(lamp.instanceId)
        if (lb) {
          bf.targetX = clamp(lb.x + this.rng.range(-48, 48), 110, ROOM_WORLD_WIDTH - 110)
          bf.targetY = clamp(lb.y - this.rng.range(36, 76), 130, 440)
        }
      } else {
        bf.targetX = this.rng.range(180, ROOM_WORLD_WIDTH - 180)
        bf.targetY = this.rng.range(150, 420)
      }
    }

    const dx = bf.targetX - bf.x
    const dy = bf.targetY - bf.y
    const speed = this.reducedMotion ? 55 : 115
    const dist = Math.hypot(dx, dy) || 1
    const desiredVx = (dx / dist) * Math.min(speed, dist * 2.1)
    const desiredVy = (dy / dist) * Math.min(speed, dist * 2.1) + Math.sin(this.simTime * 3.4) * 18
    bf.vx += (desiredVx - bf.vx) * clamp(dt * 4, 0, 1)
    bf.vy += (desiredVy - bf.vy) * clamp(dt * 4, 0, 1)
    bf.x = clamp(bf.x + bf.vx * dt, 70, ROOM_WORLD_WIDTH - 70)
    bf.y = clamp(bf.y + bf.vy * dt, 100, ROOM_FLOOR_Y - 52)
  }

  flipTray(): void {
    this.seedTray.soft = !this.seedTray.soft
    this.callbacks.onSound?.('pop')
  }

  tossSeed(): void {
    this.seedTray.bloomed = false
    this.seedTray.seedX = this.seedTray.trayX
    this.seedTray.seedY = ROOM_FLOOR_Y - 40
    this.seedTray.seedVx = this.rng.range(-190, 120)
    this.seedTray.seedVy = -460
    this.callbacks.onSound?.('chime')
  }

  private stepSeedTray(dt: number): void {
    const st = this.seedTray
    if (st.bloomed) return
    st.seedX += st.seedVx * dt
    st.seedY += st.seedVy * dt + 420 * dt * dt
    st.seedVy += 840 * dt
    if (st.seedX < 64 || st.seedX > ROOM_WORLD_WIDTH - 64) {
      st.seedX = clamp(st.seedX, 64, ROOM_WORLD_WIDTH - 64)
      st.seedVx *= -0.7
    }
    if (st.seedY >= ROOM_FLOOR_Y - 22 && st.seedVy > 0) {
      st.seedY = ROOM_FLOOR_Y - 22
      if (Math.abs(st.seedX - st.trayX) < 58 && st.soft) {
        st.bloomed = true
        st.bloomCount += 1
        st.seedVx = 0
        st.seedVy = 0
        this.burst(st.seedX, st.seedY - 12, 14, '#ffae94', 110)
        this.callbacks.onSound?.('spark')
        this.maomao.speech = '接住啦，开了朵小花！'
        this.maomao.speechUntil = this.simTime + 2.4
      } else if (Math.abs(st.seedVy) > 140) {
        st.seedVy *= -0.58
        st.seedVx *= 0.8
        this.callbacks.onSound?.('pop')
      } else {
        st.seedVy = 0
        st.seedVx *= 0.8
      }
    }
  }

  private stepParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      if (p.life <= 0) {
        this.particles.splice(i, 1)
        continue
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 170 * dt
    }
  }

  // ---- Leave & Revisit lifecycle ----

  markLeavingRoom(): void {
    const now = this.clock()
    this.cancelDrag()
    this.snapshot.lastLeftAt = now
    this.snapshot.leaveBatchId = `leave-${now.toString(36)}-${(this.opSeq + 1).toString(36)}`
    this.commit('leave')
  }

  processRevisit(options?: { forceWalk?: boolean }): RevisitOutcome {
    const outcome = applyRevisitIfEligible(this.snapshot, this.clock(), options)
    if (outcome.applied) {
      this.snapshot = outcome.snapshot
      this.syncBodiesFromSnapshot()
      if (this.snapshot.craft?.active) {
        this.restoreCraftRuntime(this.snapshot.craft)
      } else {
        this.craft = null
      }
      this.shadows = computeProjectedShadows(
        this.snapshot.things,
        this.bodies,
        this.snapshot.curtains,
        this.playerHeldId,
      )
      if (outcome.summary) {
        this.maomao.speech = outcome.summary
        this.maomao.speechUntil = this.simTime + 3.4
      }
      this.callbacks.onCommit?.({
        opId: this.snapshot.lastOpId,
        baseRevision: this.snapshot.revision - 1,
        reason: 'revisit',
        snapshot: cloneSnapshot(this.snapshot),
      })
    }
    return outcome
  }
}
