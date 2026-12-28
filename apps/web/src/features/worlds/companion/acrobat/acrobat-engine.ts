import type {
  AcrobatActorState,
  AcrobatButterfly,
  AcrobatCoil,
  AcrobatDebugSnapshot,
  AcrobatFlight,
  AcrobatGameKind,
  AcrobatHitTarget,
  AcrobatLedge,
  AcrobatMiniToys,
  AcrobatParticle,
  AcrobatPetal,
  AcrobatPlan,
  AcrobatSeedState,
  AcrobatTrailDot,
  AcrobatTrayState,
} from './types'
import { MAOMAO_APOTHECARY_THEME, type AcrobatCharacterTheme } from './themes'
import { ReactionMotion } from './reaction-motion'
import type { Sequence } from './character-reactions'
import type { PerformanceIntent } from '../types'

const BASE_GRAVITY = 1700
const SEED_RADIUS = 17

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

class SeededRng {
  private s: number
  constructor(seed: number) {
    this.s = (Math.floor(seed) >>> 0) || 0x9e3779b9
  }
  next(): number {
    let x = this.s
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.s = x >>> 0
    return (this.s % 1_000_000) / 1_000_000
  }
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next()
  }
  chance(p: number): boolean {
    return this.next() < p
  }
}

export type AcrobatCallbacks = {
  onSound?: (hz: number, dur: number, toHz: number, vol?: number) => void
  onStateChange?: () => void
}

export type AcrobatViewportHints = {
  /** Confine the actor, toys and speech to the character page's own stage. */
  room?: boolean
  width: number
  height: number
  /** Top Y coordinate of the chat composer box (used as primary ground ledge). */
  composerTopY?: number
  /** Left & right bounds of the chat container if narrower than viewport. */
  chatLeftX?: number
  chatRightX?: number
  /** Top header rim Y (optional high perch). */
  headerTopY?: number
}

/**
 * Full-screen acrobatic companion simulation ported faithfully from `别跑，它会听见.html`
 * and adapted directly onto live Folio chat pages (multi-level ledges, parabolic jumps,
 * sprint + skid-brake + dust, weighted tumble rolls, butterfly chase & perch,
 * bouncing golden seed + draggable soft/hard tray, curtain hide-and-peek, and
 * interactive firefly lamp / grass doll shadow / spinning windmill).
 */
export class ChatAcrobatEngine {
  W = 1280
  H = 820
  small = false
  room = false
  scaleM = 1
  get rollDuration(): number { return this.room ? 0.72 : 0.96 }
  get kind() { return this.theme.kind }
  get blinking() { return this.motion?.blinking }
  // Drawing and tapping must agree about the space reserved above the head,
  // particularly in the short mobile room.
  get actorSide(): number {
    return this.room
      ? Math.min(123 * this.scaleM, Math.max(1, (this.actor.y - 48) / 0.91))
      : (this.small ? 106 : 122) * this.scaleM
  }
  get actorFoot(): number { return this.actorSide * (246 / 256) }
  private get speed() {
    return this.small ? this.theme.locomotion.maxSpeedMobile : this.theme.locomotion.maxSpeedDesktop
  }
  private get canRoll() { return this.kind === 'apothecary' && this.rollAvailable }
  private rollAvailable = true
  private conversationQuiet = false
  private pendingReaction: 'listen' | 'roll' | 'seed' | 'approach' | 'sleeve' | 'pendant' | null = null
  private motion: ReactionMotion | null = null
  private lastPropTap = -9
  propAt = -9
  private walkAvailable = true

  setWalkAvailable(value: boolean): void { this.walkAvailable = value }

  private pace: { from: number; to: number; start: number; duration: number; gesture: boolean } | null = null
  private aimedToss = false
  trayHalfW = 58
  T = 0
  calm = false
  showToys = true
  quietTyping = false
  flowers = 0
  interestedAt = -9
  guardedAt = -9

  ledges: AcrobatLedge[] = []
  actor!: AcrobatActorState
  seed!: AcrobatSeedState
  tray!: AcrobatTrayState
  moth: AcrobatButterfly | null = null
  flight: AcrobatFlight | null = null
  toys!: AcrobatMiniToys
  particles: AcrobatParticle[] = []
  petals: AcrobatPetal[] = []
  trail: AcrobatTrailDot[] = []

  // Autonomous mind state
  private plan: AcrobatPlan | null = null
  private restUntil = 0.45
  private energy = 0.85
  private missCount = 0
  private usedCooldowns: Partial<Record<AcrobatGameKind, number>> = {}
  private lastKind: AcrobatGameKind | '' = ''
  private lastHideLedge = 0
  private hushUntil = 0
  private flyAt = 1.6
  private breakAt = 5.5
  private dodgeUntil = 0
  private hideAt = 4.2
  private perchAt = 4.0
  private dareAt = 0
  private stillSince = 0
  private disturbUntil = 0
  private decoy: { k: number; at: number } | null = null
  private requestKind: AcrobatGameKind | null = null
  private lastCurtainFound: 'left' | 'right' | '' = ''
  private familiarTapCount = 0
  private familiarSeekCount = 0

  // Interactive pointer drag state
  grip: {
    kind: 'seed' | 'tray' | 'doll' | 'windmill' | 'lamp'
    ox: number
    oy: number
    oldTrayBase: number
    slot: number
    moved: boolean
    caught?: boolean
  } | null = null

  // Telemetry stats for verifying real vertical acrobatics
  private jumpsCompleted = 0
  private skidsCompleted = 0
  private rollsCompleted = 0
  private minVisitedY = Infinity
  private maxVisitedY = -Infinity
  private visitedLedges = new Set<number>()

  private rng: SeededRng
  private callbacks: AcrobatCallbacks
  private theme: AcrobatCharacterTheme

  constructor(options: {
    viewport: AcrobatViewportHints
    seed?: number
    reducedMotion?: boolean
    showToys?: boolean
    theme?: AcrobatCharacterTheme
    callbacks?: AcrobatCallbacks
  }) {
    this.rng = new SeededRng(options.seed ?? 20261227)
    this.calm = Boolean(options.reducedMotion)
    this.theme = options.theme ?? MAOMAO_APOTHECARY_THEME
    this.showToys = this.kind !== 'basic' && (options.showToys ?? true)
    this.callbacks = options.callbacks ?? {}
    this.buildLedges(options.viewport)
    this.resetWorld()
  }

  private buildLedges(v: AcrobatViewportHints): void {
    this.room = Boolean(v.room)
    if (this.room) {
      this.W = Math.max(1, Math.floor(v.width))
      this.H = Math.max(1, Math.floor(v.height))
      this.small = true
      this.scaleM = clamp((this.H - 72) / 185, 0.58, 1.1)
      this.trayHalfW = Math.min(this.W * 0.12, 44)
      const width = Math.min(235, this.W * 0.33)
      // The room has no chat-card rim. Its central window isn't a landing surface.
      this.ledges = [
        { id: 0, kind: 'ground', a: 6, b: this.W - 6, y: this.H - 14, visibleShelf: false },
        { id: 1, kind: 'left-shelf', a: 6, b: 6 + width, y: this.H * 0.69, visibleShelf: true },
        { id: 2, kind: 'right-shelf', a: this.W - 6 - width, b: this.W - 6, y: this.H * 0.60, visibleShelf: true },
      ]
      return
    }
    this.W = Math.max(300, Math.floor(v.width))
    this.H = Math.max(420, Math.floor(v.height))
    this.small = this.W < 690
    this.scaleM = this.small ? 0.8 : 0.96
    this.trayHalfW = this.small ? 44 : 58

    const groundY = clamp(v.composerTopY ?? this.H * 0.84, 240, this.H - 48)
    const shelfLen = Math.max(
      this.trayHalfW * 2 + 12,
      Math.min(this.W * (this.small ? 0.29 : 0.22), this.small ? 118 : 260),
    )
    // Position side shelves gracefully in the vertical band above the composer without cutting across starter cards
    const availableAbove = Math.max(180, groundY - 88)
    const leftShelfY = clamp(groundY - Math.min(this.small ? 150 : 200, availableAbove * (this.small ? 0.34 : 0.42)), 160, groundY - 84)
    const rightShelfY = clamp(groundY - Math.min(this.small ? 215 : 285, availableAbove * (this.small ? 0.48 : 0.62)), 125, leftShelfY - 46)
    // Top perch aligns cleanly along the chat card's top border (never cutting through middle of messages!)
    const topY = clamp(v.headerTopY ?? Math.max(72, this.H * 0.13), 62, rightShelfY - 48)
    const topSpanHalf = Math.min(this.W * (this.small ? 0.32 : 0.26), 240)

    this.ledges = [
      { id: 0, kind: 'ground', a: 12, b: this.W - 12, y: groundY, visibleShelf: false },
      { id: 1, kind: 'left-shelf', a: 6, b: 6 + shelfLen, y: leftShelfY, visibleShelf: true },
      { id: 2, kind: 'right-shelf', a: this.W - 6 - shelfLen, b: this.W - 6, y: rightShelfY, visibleShelf: true },
      {
        id: 3,
        kind: 'top-perch',
        a: clamp(this.W * 0.5 - topSpanHalf, 32, this.W - 160),
        b: clamp(this.W * 0.5 + topSpanHalf, 160, this.W - 32),
        y: topY,
        // Invisible/subtle rim on the card roof so no wooden bar cuts across header text!
        visibleShelf: false,
      },
    ]
  }

  resize(v: AcrobatViewportHints): void {
    const oldW = this.W
    const oldH = this.H
    const ground = this.ledges[0].y
    const perch = this.ledges[3]?.y
    this.buildLedges(v)
    if (!this.actor || (oldW === this.W && oldH === this.H && ground === this.ledges[0].y && perch === this.ledges[3]?.y)) return

    const base = this.ledges[this.actor.jump?.k ?? this.actor.base]?.id ?? 0
    const l = this.ledges[base]
    const [lo, hi] = this.bounds(base)
    this.actor.x = clamp((this.actor.x / Math.max(1, oldW)) * this.W, lo, hi)
    this.actor.y = l.y
    this.actor.base = base
    this.actor.jump = null
    this.actor.coil = null
    this.actor.skid = null
    this.actor.tumble = null
    this.actor.settle = 0
    this.actor.vx = 0
    this.actor.vy = 0
    this.pace = null
    this.motion = null
    this.actor.call = 0
    this.actor.dare = null
    this.stopPlay()

    this.setTray((this.tray.x / Math.max(1, oldW)) * this.W, this.tray.base)
    this.seed.x = clamp((this.seed.x / Math.max(1, oldW)) * this.W, SEED_RADIUS, this.W - SEED_RADIUS)
    this.seed.y = Math.min(this.ledges[0].y - SEED_RADIUS, (this.seed.y / Math.max(1, oldH)) * this.H)
    if (this.seed.floor === 99) {
      this.seed.x = this.tray.x
      this.seed.y = this.tray.y - SEED_RADIUS
    }
    if (this.ledges[this.seed.floor]) this.seed.y = this.ledges[this.seed.floor].y - SEED_RADIUS
    this.syncToyPositions()
  }

  resetWorld(): void {
    this.interestedAt = -9
    this.guardedAt = -9
    const l1 = this.ledges[1]
    this.tray = { x: 0, y: 0, base: 0, soft: true, flipT: -5, bump: -5 }
    this.pendingReaction = null
    this.propAt = -9
    this.motion = null
    this.pace = null
    this.aimedToss = false
    this.setTray(this.W * (this.room ? 0.61 : 0.74), 0)

    const l2 = this.ledges[2]
    this.seed = {
      x: clamp(l2.a + 24, this.W * 0.68, this.W - 36),
      y: Math.max(108, l2.y - 44),
      vx: -74,
      vy: 14,
      floor: -1,
      shock: -5,
      rest: 0,
      flower: false,
      open: -5,
      lock: 0,
      hand: -1,
      offered: -1,
      help: null,
    }

    if (this.room) {
      // The palace room opens on a flowering peony. Only the apothecary
      // plays the toss-and-catch game on the shelves.
      this.seed.flower = this.kind === 'imperial'
      this.seed.x = this.seed.flower ? this.tray.x : l2.a + 20
      this.seed.y = (this.seed.flower ? this.tray.y : l2.y) - SEED_RADIUS
      this.seed.vx = this.seed.vy = 0
      this.seed.floor = this.seed.flower ? 99 : 2
    }
    const base = this.kind === 'apothecary' ? 1 : 0
    const startX = base === 0 ? this.W * (this.kind === 'basic' ? 0.5 : 0.34)
      : this.room ? this.bounds(1)[1] : clamp(l1.b - 48, ...this.bounds(1))
    this.actor = {
      x: startX,
      y: this.ledges[base].y,
      vx: 0,
      vy: 0,
      base,
      face: 1,
      mode: 'watch',
      learn: 0,
      next: this.T + (this.room ? 2.6 : 0.5),
      land: 0,
      call: 0,
      callAt: -5,
      tx: startX,
      tk: base,
      stun: 0,
      react: -9,
      lastTap: -9,
      tumble: null,
      rollFrom: startX,
      rollLength: 0,
      dare: null,
      jump: null,
      coil: null,
      skid: null,
      settle: 0,
      running: false,
      moving: false,
      stride: 0,
      cycle: 0,
      pass: false,
      text: this.conversationQuiet || this.calm ? ''
        : this.room ? (this.theme.lines.roomDebut ?? this.theme.lines.debut) : this.theme.lines.debut,
      until: this.T + 2.6,
      thought: this.T + 5,
    }
    this.visitedLedges.add(base)
    this.minVisitedY = Math.min(this.minVisitedY, this.actor.y)
    this.maxVisitedY = Math.max(this.maxVisitedY, this.actor.y)

    this.toys = {
      lampLit: true,
      lampX: l1.b - 28,
      lampY: l1.y - 22,
      lampLedge: 1,
      dollX: l1.a + 88,
      dollY: l1.y - 68,
      dollAngle: 0.08,
      dollAngVel: 0.35,
      dollRibbonFlutter: 0,
      millX: this.ledges[2].a + 44,
      millY: this.ledges[2].y - 24,
      millAngle: 0.25,
      millSpeed: 0,
      millWindDir: -1,
      millWindUntil: 0,
      swallow: null,
    }
    this.syncToyPositions()

    this.moth = this.calm || this.room || this.kind === 'basic' ? null : { x: this.W * 0.56, y: Math.max(120, this.H * 0.32), k: 2 }
    this.flight = null
    this.plan = null
    this.particles = []
    this.petals = []
    this.trail = []
    this.grip = null
    this.restUntil = this.T + 0.35
    this.flyAt = this.T + (this.room ? 3.4 : 1.2)
    this.hideAt = this.T + 3.2
    this.perchAt = this.T + 3.5
  }

  private syncToyPositions(): void {
    const l1 = this.ledges[1]
    const l2 = this.ledges[2]
    this.toys.lampX = clamp(l1.b - 26, l1.a + 24, l1.b - 20)
    this.toys.lampY = l1.y - 20
    this.toys.dollX = clamp(l1.a + Math.min(92, (l1.b - l1.a) * 0.42), l1.a + 52, l1.b - 48)
    this.toys.dollY = l1.y - 64
    this.toys.millX = clamp(l2.a + 38, l2.a + 24, l2.b - 24)
    this.toys.millY = l2.y - 22
    if (this.room) {
      this.toys.lampX = l1.a + 27
      this.toys.dollX = l1.a + 20
      this.toys.dollY = l1.y - Math.min(94, l1.y - 48) + 32
      this.toys.millX = l2.b - 30
    }
  }

  setRollAvailable(value: boolean): void {
    this.rollAvailable = value
    if (!value) {
      if (this.pendingReaction === 'roll') this.pendingReaction = null
      this.actor.tumble = null
    }
  }

  setConversationQuiet(value: boolean): void {
    this.conversationQuiet = value
    if (value) this.settleActor()
  }

  private settleActor(): void {
    // A response may arrive between pointerdown and pointerup. Cancel any
    // held prop before a late release can throw a seed or change tray settings.
    if (this.grip) this.pointerUp(0, 0, true)
    this.pendingReaction = null
    this.propAt = -9
    this.motion = null
    this.pace = null
    this.stopPlay()
    const a = this.actor
    a.text = ''
    a.lastTap = this.lastPropTap = -9
    a.until = this.T
    a.tumble = a.coil = a.dare = a.skid = null
    a.call = 0
    a.running = a.moving = false
    a.react = this.interestedAt = this.guardedAt = -9
    if (!a.jump) a.vx = 0
    a.mode = 'quiet'
    this.moth = this.flight = null
    this.particles = []
    this.petals = []
    this.trail = []
  }

  setReducedMotion(value: boolean): void {
    this.calm = value
    if (value) this.settleActor()
  }

  setQuietTyping(value: boolean): void {
    this.quietTyping = value
    if (!value || this.calm || this.conversationQuiet || this.pendingReaction) return
    if (this.kind !== 'apothecary') {
      this.pace = null
      this.motion = null
      if (!this.actor.jump) this.actor.vx = 0
      return
    }
    if (this.room) {
      this.stopPlay()
      this.actor.dare = null
      this.actor.call = 0
      this.actor.next = this.T
    } else if (this.actor.base === 0 && !this.actor.jump && !this.actor.coil) {
      const shelf = this.ledges[this.actor.x < this.W * 0.5 ? 1 : 2]
      this.jump((shelf.a + shelf.b) * 0.5, shelf.id)
    }
  }

  setShowToys(value: boolean): void {
    this.showToys = this.kind !== 'basic' && value
    this.callbacks.onStateChange?.()
  }

  bounds(k: number): [number, number] {
    const l = this.ledges[k] ?? this.ledges[0]
    const pad = Math.min(34, (l.b - l.a) * 0.25)
    return [Math.max(28, l.a + pad), Math.min(this.W - 28, l.b - pad)]
  }

  setTray(x: number, k: number): void {
    const idx = this.ledges[k] ? k : 0
    const l = this.ledges[idx]
    this.tray.base = idx
    this.tray.x = clamp(x, l.a + this.trayHalfW, l.b - this.trayHalfW)
    this.tray.y = l.y - 20
  }

  say(text: string, duration = 1.8): void {
    if (this.conversationQuiet || this.calm) return
    this.actor.text = text
    this.actor.until = this.T + duration
  }

  private notice(text: string, duration = 1.4): void {
    if (this.T < this.hushUntil || this.T < this.actor.until) return
    this.say(text, duration)
    this.hushUntil = this.T + this.rng.range(3.5, 6.8)
  }

  private pitch(hz: number, dur = 0.12, toHz = hz * 0.6, vol = 0.05): void {
    if (this.conversationQuiet || this.calm) return
    this.callbacks.onSound?.(hz, dur, toHz, vol)
  }

  private burst(x: number, y: number, n: number, color: string, speed = 150): void {
    if (this.calm || this.conversationQuiet) return
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2)
      const v = this.rng.range(22, speed)
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 56,
        r: this.rng.range(2, 5.4),
        life: this.rng.range(0.35, 0.88),
        c: color,
      })
    }
    if (this.particles.length > 90) {
      this.particles.splice(0, this.particles.length - 90)
    }
  }

  hiding(): AcrobatPlan | null {
    return this.plan?.hiding ? this.plan : null
  }

  hasCurtainShadow(): boolean {
    return this.showToys && this.toys.lampLit
  }

  // ---- Chat-driven lively reactions (no separate page needed!) ----

  private playSteps(beats: Sequence): void {
    const a = this.actor
    a.call = a.vx = 0
    a.mode = 'play'
    a.react = -9
    if (!this.walkAvailable && beats.some(beat => 'to' in beat)) {
      a.next = this.T + 1.8
      return
    }
    this.motion = new ReactionMotion(beats, a.x, this.paceBounds(), this.scaleM)
  }

  onChatMessageSent(): void {
    if (this.calm || this.conversationQuiet) return
    this.notifyPlayerAction()
    if (this.theme.reaction) {
      this.actor.lastTap = this.lastPropTap = -9
      this.say('', 0)
      this.playSteps(this.theme.reaction.listen)
      return
    }
    this.pendingReaction = 'listen'
    const lines = this.theme.lines.chatSent
    this.say(lines[Math.floor(this.rng.next() * lines.length)], 1.25)
  }

  onChatReplyArrived(mood?: string, intent?: PerformanceIntent): void {
    if (intent === 'quiet_companion' || mood === 'silent') {
      this.setConversationQuiet(true)
      return
    }
    if (this.calm || this.conversationQuiet) return
    this.notifyPlayerAction()
    const lines = this.theme.lines
    this.actor.next = this.T + 1.8
    this.actor.call = 0
    this.actor.react = this.T
    const profile = this.theme.reaction
    if (profile) {
      // The verified answer already speaks for this character. Keep the
      // greeting separate, and approach only on an explicit curious intent.
      this.actor.lastTap = this.lastPropTap = -9
      this.say('', 0)
      if (intent === 'curious_step') this.playSteps(profile.approach ?? profile.listen)
      else if (!(intent === 'bashful_react' || (!intent && mood === 'flustered'))) this.playSteps(profile.acknowledge)
      return
    }
    if (this.canRoll && (intent === 'playful_tumble' || (!intent && mood === 'warm' && this.seed.flower))) {
      this.say(intent ? lines.doubleTapRoll : lines.chatReplyWarm, 1.9)
      this.pendingReaction = 'roll'
      if (this.seed.flower) this.loosePetals()
    } else if (intent === 'curious_step') {
      this.pendingReaction = 'approach'
      this.say(lines.chatReplyWarm, 1.6)
    } else if (intent === 'bashful_react' || (!intent && mood === 'flustered')) {
      if (this.kind === 'imperial') this.pendingReaction = 'sleeve'
      this.say(lines.chatReplyBashful, 1.8)
    } else if (mood === 'sharp' || mood === 'guarded') {
      this.guardedAt = this.T
      this.say(lines.chatReplyDry, 1.6)
    } else if (mood === 'warm') {
      // Stay close without interrupting a comforting answer.
      if (this.kind === 'imperial') this.actor.face = this.actor.x < this.W / 2 ? 1 : -1
      else this.guardedAt = this.T
      if (!intent) this.say(lines.chatReplyWarm, 1.9)
      else this.actor.until = this.T
    } else {
      if (intent === 'idle_rest') this.guardedAt = this.T
      this.say(lines.chatReply[Math.floor(this.rng.next() * lines.chatReply.length)], 1.65)
    }
  }

  // A measured step on the current ledge, with a pause before Jinshi turns.
  private startPace(target: number, action?: 'listen' | 'approach' | 'sleeve' | 'pendant'): void {
    const a = this.actor
    if (!this.walkAvailable) {
      a.vx = 0
      a.face = target >= a.x ? 1 : -1
      if (action === 'sleeve') a.react = this.T
      a.next = this.T + 1.8
      return
    }
    const [lo, hi] = this.paceBounds()
    const to = clamp(target, lo, hi)
    const gesture = action === 'sleeve'
    const duration = Math.max(0.35, 1.5 * Math.abs(to - a.x) / this.speed)
    const start = this.T + (this.kind === 'imperial' ? 0.17 : 0)
    this.pace = { from: a.x, to, start, duration, gesture }
    a.react = -9
    a.vx = 0
    const hold = gesture ? 1.25 : 1.05
    a.next = start + duration + hold
  }

  private paceBounds(): [number, number] {
    const a = this.actor
    const [lo, hi] = this.bounds(a.base)
    if (this.kind === 'basic' || this.tray.base !== a.base) return [lo, hi]
    const gap = this.trayHalfW + 26 * this.scaleM
    const left = this.tray.x - gap
    const right = this.tray.x + gap
    if (left > lo && (a.x < this.tray.x || right >= hi)) return [lo, left]
    return right < hi ? [right, hi] : [lo, hi]
  }

  private stepPace(dt: number): void {
    const p = this.pace!
    const a = this.actor
    const u = clamp((this.T - p.start) / p.duration, 0, 1)
    const x = p.from + (p.to - p.from) * u * u * (3 - 2 * u)
    a.vx = (x - a.x) / dt
    a.x = x
    if (Math.abs(a.vx) > 1) a.face = a.vx > 0 ? 1 : -1
    if (u < 1) return
    this.pace = null
    a.vx = 0
    if (p.gesture) {
      a.face = p.to < p.from ? 1 : -1
      a.react = this.T
    }
  }

  // Never start a second jump or look up ledge -1 while in the air. Reactions
  // triggered during an existing jump/tumble get the next stable foothold.
  private playReaction(): void {
    const action = this.pendingReaction
    this.pendingReaction = null
    const a = this.actor
    a.call = 0
    a.mode = 'play'
    if (action === 'approach' || action === 'sleeve' || action === 'pendant' ||
        (action === 'listen' && this.kind !== 'apothecary')) {
      const [lo, hi] = this.paceBounds()
      const dir = a.x - lo > hi - a.x ? -1 : 1
      const step = Math.min(42 * this.scaleM, (hi - lo) * 0.55)
      const target = action === 'pendant' ? this.toys.dollX + 38 : a.x + dir * step
      this.startPace(target, action)
      return
    }
    if (action === 'roll') {
      const [lo, hi] = this.bounds(a.base)
      const dir = hi - a.x > a.x - lo ? 1 : -1
      const clearance = this.tray.base === a.base && dir * (this.tray.x - a.x) > 0
        ? Math.max(10, Math.abs(this.tray.x - a.x) - this.trayHalfW - 24)
        : Infinity
      this.startRoll(dir, Math.min(86 * this.scaleM, Math.max(hi - a.x, a.x - lo), clearance))
      this.interestedAt = this.T + this.rollDuration
      a.next = this.T + this.rollDuration + 1.1
      return
    }
    const landing = this.tray.x > this.W / 2 ? this.tray.x - 68 : this.tray.x + 68
    if (this.room) {
      this.jump(action === 'seed' ? landing : this.W * 0.28, 0)
    } else {
      const k = a.base === 0 ? (a.x < this.W * 0.5 ? 1 : 2) : 0
      this.jump((this.ledges[k].a + this.ledges[k].b) / 2, k)
    }
    a.next = this.T + (action === 'seed' ? 1.6 : 1.2)
  }

  // ---- Direct Player Actions ----

  private notifyPlayerAction(): void {
    this.pendingReaction = null
    if (this.pace || this.motion) this.actor.vx = 0
    this.propAt = -9
    this.motion = null
    this.pace = null
    this.interestedAt = -9
    this.guardedAt = -9
    this.actor.dare = null
    this.requestKind = null
    if (this.plan?.kind === 'roll') this.actor.tumble = null
    this.stopPlay(0.75)
    this.breakAt = this.T + this.rng.range(4.5, 7.5)
    this.disturbUntil = this.T + 0.45
    if (this.flight?.pin || this.flight?.invite) this.flutterAway()
  }

  private stopPlay(delay = 0.2): void {
    if (this.plan) {
      if (this.plan.hiding || this.plan.sniff || this.plan.freeze) {
        this.actor.next = this.T
        this.actor.vx = 0
      }
      if (this.actor.coil && this.actor.mode === 'roam') this.actor.coil = null
      this.plan = null
    }
    this.restUntil = this.T + delay
  }

  tossSeed(): void {
    if (this.grip || this.kind === 'basic' || this.conversationQuiet || this.calm) return
    if (this.kind === 'imperial' && this.room) {
      this.loosePetals()
      this.say(this.theme.lines.bloom)
      return
    }
    this.notifyPlayerAction()
    const wasFlower = this.seed.flower
    this.seed.flower = false
    const x = this.seed.x
    const y = this.seed.y
    if (this.room) {
      // The button tosses in front of the wall shelves, towards the tray.
      // Drag throws still bounce off any platform under the release point.
      const apex = Math.min(76, y - 3, this.tray.y - SEED_RADIUS - 3)
      const vy = -Math.sqrt(2 * BASE_GRAVITY * (y - apex))
      const flight = (-vy + Math.sqrt(2 * BASE_GRAVITY * (this.tray.y - SEED_RADIUS - apex))) / BASE_GRAVITY
      const vx = (this.tray.x - x) * 0.12 / (1 - Math.exp(-0.12 * flight))
      this.releaseSeed(x, y, vx, vy)
      this.aimedToss = true
      if (!this.calm && this.kind === 'apothecary') this.pendingReaction = 'seed'
    } else {
      const vx = (this.W * 0.5 - x) * 0.65 + this.rng.range(-180, 180)
      const vy = -Math.min(1040, Math.sqrt(2 * BASE_GRAVITY * Math.max(120, y - this.H * 0.14)))
      this.releaseSeed(x, y, vx, vy)
    }
    this.burst(x, y, 14, '#fff3a1', 160)
    this.pitch(430, 0.22, 1080, 0.05)
    this.actor.next = this.T
    this.actor.call = 0
    if (wasFlower) {
      this.actor.learn = 0
      this.say(this.theme.lines.tossAgain, 1.6)
    } else {
      this.say(this.theme.lines.tossSeed, 1.3)
    }
    this.callbacks.onStateChange?.()
  }

  flipTray(): void {
    if (this.kind === 'basic' || (this.kind === 'imperial' && this.room)) return
    this.notifyPlayerAction()
    if (this.seed.flower) this.tossSeed()
    this.tray.soft = !this.tray.soft
    if (this.tray.soft) this.markTrayOffered()
    this.tray.flipT = this.T
    this.pitch(this.tray.soft ? 480 : 220, 0.14, 320, 0.05)
    if (this.seed.floor === 99 && !this.tray.soft) {
      this.releaseSeed(this.tray.x, this.tray.y - SEED_RADIUS - 2, (this.W * 0.5 - this.tray.x) * 0.9, -920)
      this.burst(this.tray.x, this.tray.y, 15, '#ffe391', 160)
      this.say(this.theme.lines.trayFlipBounce, 1.5)
    }
    this.callbacks.onStateChange?.()
  }

  callToPoint(x: number, k: number): void {
    if (!this.ledges[k] || (this.kind === 'basic' && k !== 0)) return
    this.notifyPlayerAction()
    const [lo, hi] = this.bounds(k)
    this.actor.tx = clamp(x, lo, hi)
    this.actor.tk = k
    this.actor.call = this.T + Math.max(2.3, Math.abs(this.actor.tx - this.actor.x) / this.speed + 1.8)
    if (this.actor.coil) this.actor.coil = null
    this.actor.react = -9
    this.actor.callAt = this.T
    this.actor.next = this.T
    this.actor.stun = this.T
    this.actor.mode = 'play'
    const lines = [this.theme.lines.called, this.theme.lines.teaseBusy, this.theme.lines.chase]
    this.say(lines[Math.floor(this.rng.next() * lines.length)], 1.0)
    this.pitch(540, 0.11, 810, 0.045)
  }

  tease(direct = false): void {
    if (this.calm || this.conversationQuiet) return
    const found = this.hiding()
    const invited = Boolean(this.plan?.waiting)
    this.notifyPlayerAction()

    if (found) {
      const side = found.k === 1 ? 'left' : 'right'
      const known = this.lastCurtainFound
      if (direct) {
        this.lastCurtainFound = side
        this.familiarSeekCount += 1
      }
      this.actor.face = found.side ?? 1
      this.actor.x = clamp(this.actor.x + (found.side ?? 1) * 28, ...this.bounds(this.actor.base))
      this.actor.react = this.T
      this.actor.next = this.T + 1.05
      this.actor.call = 0
      this.actor.lastTap = -9
      this.hideAt = this.T + this.rng.range(4, 8)
      this.burst(this.actor.x + this.actor.face * 34, this.actor.y - 72, 12, '#ffe59b', 140)
      this.say(known && direct ? this.theme.lines.hidingAgain : this.theme.lines.foundHiding, 1.8)
      return
    }

    if (this.actor.jump || this.actor.coil || this.actor.skid || this.actor.settle || (this.actor.tumble !== null && this.T - this.actor.tumble < this.rollDuration)) {
      this.say(this.theme.lines.teaseBusy, 1.0)
      return
    }

    const l = this.ledges[this.actor.base]
    const dx: 1 | -1 = l.b - this.actor.x > this.actor.x - l.a ? 1 : -1
    const margin = this.room ? Math.min(34, (l.b - l.a) * 0.25) : 38
    const roomForRoll = dx > 0 ? l.b - this.actor.x - margin : this.actor.x - l.a - margin
    this.actor.vx = 0
    this.actor.call = 0
    this.actor.running = false
    this.actor.moving = false
    this.actor.mode = 'play'
    const profile = this.theme.reaction
    const repeated = this.T - (profile && !direct ? this.lastPropTap : this.actor.lastTap) < 1.6
    if (profile) {
      if (direct) this.actor.lastTap = repeated ? -9 : this.T
      else {
        this.lastPropTap = repeated ? -9 : this.T
        this.propAt = this.T
      }
      this.playSteps(repeated ? profile.listen : profile.tap)
      this.say((direct ? profile.touch : profile.lines)[repeated ? 1 : 0], 1.7)
      this.pitch(repeated ? 680 : 520, 0.09, repeated ? 480 : 640, 0.025)
      return
    }
    this.burst(this.actor.x, this.actor.y - 74, 9, '#ffae85', 130)
    if (this.kind !== 'apothecary') {
      const sleeve = repeated && this.kind === 'imperial'
      this.actor.lastTap = repeated ? -9 : this.T
      this.actor.react = this.T
      this.actor.next = this.T + 1.25
      if (sleeve) this.pendingReaction = 'sleeve'
      else if (this.kind === 'imperial') this.guardedAt = this.T
      this.say(sleeve ? this.theme.lines.doubleTapRoll : this.theme.lines.teaseGrounded, 1.5)
    } else if (this.canRoll && repeated && roomForRoll >= (this.room ? 10 : 35 * this.scaleM)) {
      this.familiarTapCount += 1
      this.startRoll(dx, Math.min(82 * this.scaleM, roomForRoll))
      this.actor.lastTap = -9
      this.actor.react = -9
      this.actor.next = this.T + 0.98
      this.say(this.familiarTapCount > 2 ? this.theme.lines.familiarTap : this.theme.lines.doubleTapRoll, 1.3)
    } else {
      this.familiarTapCount += 1
      this.actor.lastTap = this.T
      this.actor.react = this.T
      this.actor.next = this.T + 1.05
      if (!this.calm && (this.familiarTapCount >= 2 || invited) && roomForRoll > 44 && this.T >= this.dareAt) {
        this.dareAt = this.T + this.rng.range(4, 7)
        this.actor.dare = {
          at: this.T + 0.52,
          x: this.actor.x + dx * Math.min(roomForRoll, this.rng.range(76, 140)),
          k: this.actor.base,
        }
        this.say(invited ? this.theme.lines.chase : this.theme.lines.teaseGrounded, 1.4)
      } else {
        this.say(invited ? this.theme.lines.caught : this.theme.lines.teaseGrounded, 1.4)
      }
    }
  }

  private startRoll(dir: 1 | -1, length: number): void {
    this.actor.face = dir
    this.actor.rollLength = length
    this.actor.rollFrom = this.actor.x
    this.actor.tumble = this.T
    this.actor.vx = 0
    this.actor.react = -9
    this.rollsCompleted += 1
    this.burst(this.actor.x, this.actor.y, 6, '#f9dc86', 85)
    this.pitch(310, 0.16, 480, 0.04)
  }

  // ---- Interactive Mini-Toys on Ledges ----

  toggleLamp(): void {
    this.toys.lampLit = !this.toys.lampLit
    this.burst(this.toys.lampX, this.toys.lampY - 8, this.toys.lampLit ? 12 : 4, this.toys.lampLit ? '#f4ff78' : '#a8b5ab', 90)
    this.pitch(this.toys.lampLit ? 560 : 320, 0.14, this.toys.lampLit ? 820 : 220, 0.045)
    this.say(this.toys.lampLit ? this.theme.lines.lampOn : this.theme.lines.lampOff, 1.9)
    this.callbacks.onStateChange?.()
  }

  spinWindmill(dir?: 1 | -1): void {
    const d: 1 | -1 = dir ?? -1
    this.toys.millSpeed = d * 9.6
    this.toys.millWindDir = d
    this.toys.millWindUntil = this.T + 2.8
    this.toys.dollAngVel += d * 3.1
    this.burst(this.toys.millX, this.toys.millY - 6, 10, '#ffe3a8', 110)
    this.pitch(240, 0.24, 150, 0.05)

    // Launch a folded paper swallow across the chat page from right shelf to left shelf!
    if (!this.calm && !this.toys.swallow) {
      const l1 = this.ledges[1]
      const l2 = this.ledges[2]
      this.toys.swallow = {
        fromX: this.toys.millX,
        fromY: this.toys.millY - 12,
        toX: l1.b - 36,
        toY: l1.y - 16,
        dir: -1,
        start: this.T,
        span: this.small ? 1.5 : 2.1,
      }
      this.callToPoint(l1.b - 48, 1)
      this.say(this.theme.lines.windmillSpin, 1.7)
    }
    this.callbacks.onStateChange?.()
  }

  nudgeDoll(): void {
    if (!this.showToys || this.calm || this.conversationQuiet) return
    const pendant = this.kind === 'imperial'
    if (pendant) {
      this.notifyPlayerAction()
      this.pendingReaction = 'pendant'
      if (this.seed.flower) this.loosePetals()
    }
    this.toys.dollAngVel += (this.rng.chance(0.5) ? 1 : -1) * 3.4
    this.burst(this.toys.dollX, this.toys.dollY, 7, '#ffcf7d', 85)
    this.pitch(pendant ? 1030 : 420, pendant ? 0.21 : 0.1, pendant ? 890 : 300, 0.04)
    if (pendant || this.toys.lampLit) {
      this.say(this.theme.lines.dollNudge, 1.6)
    }
  }

  // ---- Hit testing & pointer interaction ----

  hitTest(x: number, y: number): AcrobatHitTarget | null {
    if (this.calm || this.conversationQuiet) return null
    if (this.kind === 'basic') {
      const top = this.actor.y - this.actorFoot
      return Math.abs(x - this.actor.x) < this.actorSide * 0.33 && y >= top && y < top + this.actorSide
        ? { kind: 'cat' } : null
    }
    const h = this.hiding()
    if (this.room && Math.abs(x - this.actor.x) < 30 * this.scaleM &&
        y > this.actor.y - 91 * this.scaleM && y < this.actor.y) return { kind: 'cat' }
    if (h) {
      const lx = this.actor.x + this.lookOutOffset(h)
      if (Math.abs(x - lx) < 46 && y > this.actor.y - 118 && y < this.actor.y + 8) {
        return { kind: 'cat' }
      }
    }
    if (Math.hypot(this.seed.x - x, this.seed.y - (this.seed.flower ? 22 : 0) - y) < (this.seed.flower ? 38 : 32)) {
      return { kind: 'seed' }
    }
    if (Math.abs(x - this.tray.x) < this.trayHalfW + 8 && Math.abs(y - this.tray.y - 6) < 26) {
      return { kind: this.kind === 'imperial' && this.room ? 'seed' : 'tray' }
    }
    if (this.moth && Math.hypot(this.moth.x - x, this.moth.y - y) < 30) {
      return { kind: 'moth' }
    }
    if (this.showToys) {
      if (Math.hypot(this.toys.lampX - x, this.toys.lampY - y) < 28) return { kind: 'lamp' }
      if (Math.hypot(this.toys.dollX - x, this.toys.dollY - y) < 30) return { kind: 'doll' }
      if (Math.hypot(this.toys.millX - x, this.toys.millY - y) < 32) return { kind: 'windmill' }
    }
    const catH = (this.small ? 104 : 116) * this.scaleM
    if (
      Math.abs(x - this.actor.x) < (this.actor.running || this.actor.skid ? 46 : 40) * this.scaleM &&
      y > this.actor.y - catH &&
      y < this.actor.y + 8
    ) {
      return { kind: 'cat' }
    }
    // Check visible shelves (so tapping a shelf calls Maomao leaping up to it!)
    for (const l of this.ledges) {
      if (!l.visibleShelf) continue
      if (x >= l.a && x <= l.b && Math.abs(y - l.y) <= 22) {
        return { kind: 'ledge', ledgeIndex: l.id }
      }
    }
    return null
  }

  nearestLedge(x: number, y: number): number {
    let best = 0
    let bestDist = Infinity
    for (const l of this.ledges) {
      const dx = Math.max(l.a - x, 0, x - l.b)
      const dist = Math.hypot(dx, l.y - y)
      if (dist < bestDist) {
        bestDist = dist
        best = l.id
      }
    }
    return best
  }

  pointerDown(x: number, y: number): AcrobatHitTarget | null {
    const target = this.hitTest(x, y)
    if (!target) return null

    if (target.kind === 'moth') {
      if (this.flight?.pin) {
        this.notifyPlayerAction()
        this.actor.react = this.T
        this.actor.next = this.T + 0.85
        this.say(this.theme.lines.butterfly, 1.2)
        this.burst(x, y, 10, '#baffee', 110)
      } else {
        this.burst(x, y, 16, '#82ffe6', 140)
        this.pitch(880, 0.18, 1240, 0.045)
        this.callToPoint(x, this.moth?.k ?? this.nearestLedge(x, y))
        this.flight = null
      }
      return target
    }
    if (target.kind === 'lamp') {
      this.toggleLamp()
      return target
    }
    if (target.kind === 'windmill') {
      this.spinWindmill()
      return target
    }
    if (target.kind === 'doll') {
      this.nudgeDoll()
      return target
    }
    if (target.kind === 'cat') {
      this.tease(true)
      return target
    }
    if (target.kind === 'ledge') {
      this.callToPoint(x, target.ledgeIndex)
      return target
    }
    if (target.kind === 'seed') {
      if (this.seed.flower) {
        this.tossSeed()
        return target
      }
      this.notifyPlayerAction()
      this.seed.floor = -1
      this.seed.rest = 0
      this.seed.vx = 0
      this.seed.vy = 0
      this.actor.next = this.T
      this.actor.call = 0
      this.trail = []
      this.grip = { kind: 'seed', ox: this.seed.x, oy: this.seed.y, oldTrayBase: this.tray.base, slot: this.tray.base, moved: false }
      this.pitch(340, 0.09, 510, 0.04)
      return target
    }
    if (target.kind === 'tray') {
      this.notifyPlayerAction()
      this.grip = { kind: 'tray', ox: this.tray.x, oy: this.tray.y, oldTrayBase: this.tray.base, slot: this.tray.base, moved: false }
      this.pitch(340, 0.09, 510, 0.04)
      return target
    }
    return null
  }

  pointerMove(x: number, y: number): void {
    if (!this.grip) return
    if (Math.hypot(x - this.grip.ox, y - this.grip.oy) > 6) this.grip.moved = true
    if (this.grip.kind === 'seed') {
      this.seed.x = clamp(x, SEED_RADIUS, this.W - SEED_RADIUS)
      this.seed.y = clamp(y, 56, this.ledges[0].y - SEED_RADIUS)
    } else if (this.grip.kind === 'tray') {
      this.tray.x = clamp(x, this.trayHalfW, this.W - this.trayHalfW)
      this.tray.y = clamp(y, 76, this.ledges[0].y - 20)
      this.grip.slot = this.nearestLedge(this.tray.x, this.tray.y + 20)
    }
  }

  pointerUp(vx = 0, vy = 0, cancel = false): void {
    const h = this.grip
    if (!h) return
    this.grip = null
    if (h.kind === 'tray') {
      if (cancel && h.caught) this.seed.help = null
      this.setTray(cancel ? h.ox : this.tray.x, cancel ? h.oldTrayBase : h.slot)
      if (!cancel && !h.moved) {
        this.flipTray()
      } else if (!cancel) {
        if (h.oldTrayBase !== this.tray.base || Math.abs(h.ox - this.tray.x) > 6) this.markTrayOffered()
        this.pitch(195, 0.12, 85, 0.04)
        this.burst(this.tray.x, this.tray.y, 6, '#ffd188', 90)
      }
    } else if (h.kind === 'seed') {
      if (cancel) {
        this.releaseSeed(h.ox, h.oy, 0, 0)
      } else if (!h.moved) {
        this.tossSeed()
      } else {
        this.releaseSeed(
          this.seed.x,
          this.seed.y,
          clamp(vx, -920, 920),
          clamp(vy, -1060, 960),
        )
        this.seed.hand = this.T + 2.0
        this.actor.next = this.T
        this.pitch(510, 0.12, 280, 0.045)
      }
    }
  }

  // ---- Core Fixed-Step Simulation (exact `别跑，它会听见.html` feel!) ----

  step(rawDt: number): void {
    const clamped = clamp(rawDt, 0.001, 0.06)
    let remaining = clamped
    while (remaining > 0.0001) {
      const dt = Math.min(1 / 120, remaining)
      this.simulateSubstep(dt)
      remaining -= dt
    }
  }

  private simulateSubstep(dt: number): void {
    this.T += dt
    if (this.kind !== 'basic') {
      this.stepToys(dt)
      this.stepSeed(dt)
      this.stepSenses(dt)
    }

    const hide = this.hiding()
    if (hide && hide.look !== undefined && hide.want !== undefined) {
      hide.look += (hide.want - hide.look) * (1 - Math.exp(-dt * 12))
    }

    const oldX = this.actor.x
    this.stepActor(dt)

    this.actor.moving =
      !this.actor.jump &&
      !this.actor.skid &&
      !this.actor.coil &&
      !this.actor.settle &&
      (this.actor.tumble === null || this.T - this.actor.tumble >= this.rollDuration) &&
      Math.abs(this.actor.x - oldX) > dt * 9

    const sprint = this.actor.moving && Math.abs(this.actor.vx) > (this.actor.running ? 156 : 210)
    if (sprint) {
      if (!this.actor.running) this.actor.cycle = this.actor.stride < 0.5 ? 0 : 0.5
      const oldCycle = this.actor.cycle
      this.actor.cycle = (oldCycle + Math.abs(this.actor.x - oldX) / ((this.small ? 132 : 124) * this.scaleM * 1.5)) % 1
      if (!this.actor.running || Math.floor(oldCycle * 2) !== Math.floor(this.actor.cycle * 2)) {
        this.burst(this.actor.x - this.actor.face * 22, this.actor.y - 3, 2, '#ffd995', 60)
        this.checkSeedShock()
      }
    }
    this.actor.running = sprint && !this.actor.skid && this.actor.mode !== 'miss'
    if (this.actor.moving && !this.actor.skid && this.actor.mode !== 'miss') {
      const dist = Math.abs(this.actor.x - oldX)
      this.actor.stride = (this.actor.stride + Math.min(dist / (72 * this.scaleM), dt * 3.1)) % 1
      this.actor.react = -9
    }

    this.minVisitedY = Math.min(this.minVisitedY, this.actor.y)
    this.maxVisitedY = Math.max(this.maxVisitedY, this.actor.y)

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 410 * dt
      p.life -= dt
      if (p.life <= 0) this.particles.splice(i, 1)
    }
    while (this.trail.length && this.T - this.trail[0].t > 0.24) this.trail.shift()
  }

  private stepToys(dt: number): void {
    const t = this.toys
    t.millSpeed *= Math.exp(-dt * 0.92)
    if (Math.abs(t.millSpeed) < 0.08) t.millSpeed = 0
    t.millAngle = (t.millAngle + t.millSpeed * dt) % (Math.PI * 2)

    const windActive = this.T < t.millWindUntil && Math.abs(t.millSpeed) > 0.6
    const windTorque = windActive ? t.millWindDir * Math.min(1, Math.abs(t.millSpeed) / 7) * 5.8 : 0
    t.dollAngVel += (-22 * Math.sin(t.dollAngle - 0.06) + windTorque) * dt
    t.dollAngVel *= Math.exp(-dt * 1.4)
    t.dollAngle = clamp(t.dollAngle + t.dollAngVel * dt, -0.72, 0.72)
    t.dollRibbonFlutter += ((windActive ? 1.2 : 0.15) - t.dollRibbonFlutter) * clamp(dt * 8, 0, 1)

    if (t.swallow && this.T >= t.swallow.start + t.swallow.span) {
      t.swallow = null
    }
  }

  private releaseSeed(x: number, y: number, vx: number, vy: number, protect = 0.28): void {
    this.aimedToss = false
    this.seed.help = null
    this.seed.offered = -1
    this.seed.hand = -1
    this.seed.x = x
    this.seed.y = y
    this.seed.vx = vx
    this.seed.vy = vy
    this.seed.rest = 0
    this.seed.floor = -1
    this.seed.lock = this.T + protect
    this.trail = []
  }

  private markTrayOffered(): void {
    if (!this.seed.flower && this.seed.floor !== 99 && this.tray.soft && this.seed.y + SEED_RADIUS <= this.tray.y + 4) {
      this.seed.offered = this.T + 1.85
    }
  }

  private bloomSeed(): void {
    this.seed.flower = true
    this.seed.vx = 0
    if (this.conversationQuiet || this.calm) {
      this.seed.open = -9
      return
    }
    this.stopPlay(0.6)
    this.hideAt = this.T + this.rng.range(1.4, 3.8)
    this.seed.open = this.T
    this.flowers += 1
    this.burst(this.seed.x, this.seed.y, this.room ? 14 : 32, '#ffae95', 240)
    this.burst(this.seed.x, this.seed.y, this.room ? 9 : 16, '#fff6a3', 180)
    this.loosePetals()
    this.say(this.theme.lines.bloom, 2.2)
    this.pitch(660, 0.42, 1320, 0.055)
    this.requestKind = 'flower'
    this.callbacks.onStateChange?.()
  }

  private stepSeed(dt: number): void {
    const b = this.seed
    if (this.grip?.kind === 'seed') return
    if (b.floor === 99) {
      b.x = this.tray.x
      b.y = this.tray.y - SEED_RADIUS
      if (!b.flower && this.grip?.kind !== 'tray' && this.T - this.tray.flipT > 0.25) {
        b.rest += dt
        if (b.rest > (this.room ? 0.32 : 0.92)) this.bloomSeed()
      }
      return
    }
    const prevBottom = b.y + SEED_RADIUS
    b.vy += BASE_GRAVITY * dt
    b.y += b.vy * dt
    b.x += b.vx * dt
    b.vx *= 1 - 0.12 * dt
    if (b.x < SEED_RADIUS || b.x > this.W - SEED_RADIUS) {
      b.x = clamp(b.x, SEED_RADIUS, this.W - SEED_RADIUS)
      b.vx *= -0.78
    }
    if (b.y < 52) {
      b.y = 52
      b.vy = Math.abs(b.vy) * 0.58
    }

    let hitKind = -1
    let hitY = Infinity
    if (b.vy > 0) {
      // Check tray first + all ledges
      const trayLeft = this.tray.x - this.trayHalfW + 3
      const trayRight = this.tray.x + this.trayHalfW - 3
      if (
        (this.grip?.kind !== 'tray' || (this.tray.soft && this.grip.moved)) &&
        b.x >= trayLeft &&
        b.x <= trayRight &&
        prevBottom <= this.tray.y + 4 &&
        b.y + SEED_RADIUS >= this.tray.y
      ) {
        hitKind = 99
        hitY = this.tray.y
      }
      for (const l of this.ledges) {
        if (this.aimedToss && l.id !== 0) continue
        if (b.x >= l.a && b.x <= l.b && prevBottom <= l.y + 4 && b.y + SEED_RADIUS >= l.y && l.y < hitY) {
          hitKind = l.id
          hitY = l.y
        }
      }
    }

    b.floor = -1
    if (hitKind >= 0) {
      this.aimedToss = false
      b.y = hitY - SEED_RADIUS
      if (hitKind === 99) {
        this.tray.bump = this.T
        if (this.tray.soft) {
          b.floor = 99
          b.help = this.T < b.hand ? 'seed' : this.T < b.offered ? 'tray' : null
          if (this.grip?.kind === 'tray' && this.grip.moved) {
            b.help = 'tray'
            this.grip.caught = true
          }
          b.vx = 0
          b.vy = 0
          b.rest = 0
          this.burst(b.x, b.y, 10, '#b5ff99', 120)
          this.pitch(550, 0.16, 700, 0.045)
          if (!this.room) this.say(this.theme.lines.traySoftLand, 1.0)
          return
        }
        // Hard red bounce pad launches the seed sky-high!
        b.offered = -1
        b.hand = -1
        b.vy = -Math.min(1080, Math.max(780, Math.abs(b.vy) * 1.04))
        b.vx = clamp(b.vx * 0.7 + (b.x - this.tray.x) * 4 + this.rng.range(-90, 90), -620, 620)
        this.burst(b.x, b.y, 14, '#ffcc71', 150)
        this.actor.next = this.T
        this.actor.call = 0
        this.say(this.theme.lines.trayHardBounce, 0.9)
        this.pitch(300, 0.22, 950, 0.05)
      } else {
        b.hand = -1
        b.offered = -1
        const impact = b.vy
        if (impact > 130) {
          this.burst(b.x, b.y + 10, 5, '#fde78c', 75)
          this.pitch(260 + impact * 0.18, 0.09, 190, 0.03)
        }
        b.vy = impact > 155 ? -impact * 0.47 : 0
        b.vx *= impact > 155 ? 0.81 : Math.pow(0.015, dt)
        if (!b.vy) {
          b.floor = hitKind
          if (Math.abs(b.vx) < 8) b.vx = 0
        }
      }
    }

    if (!this.calm && !this.conversationQuiet && Math.hypot(b.vx, b.vy) > 160) {
      this.trail.push({ x: b.x, y: b.y, t: this.T })
    }
  }

  private checkSeedShock(): void {
    if (this.kind !== 'apothecary' || this.conversationQuiet || this.calm) return
    const b = this.seed
    const a = this.actor
    if (b.floor < 0 || b.floor === 99 || b.floor !== a.base || Math.abs(a.x - b.x) > 124 || this.T < b.lock || this.grip?.kind === 'seed' || a.mode === 'quiet' || b.flower) {
      return
    }
    let dir: 1 | -1 = Math.sign(b.x - a.x) >= 0 ? 1 : -1
    if (b.x < this.W * 0.18) dir = 1
    if (b.x > this.W * 0.82) dir = -1
    b.shock = this.T
    this.releaseSeed(b.x, b.y, dir * Math.min(640, this.W * this.rng.range(0.45, 0.72)), -this.rng.range(650, 890), 0.7)
    a.learn = Math.min(3, a.learn + 1)
    if (Math.abs(a.vx) > 185 && !a.skid && !a.settle) this.brake()
    a.react = this.T - 0.14
    if (!a.skid) a.vx = 0
    a.stun = this.T + 0.4
    a.mode = 'miss'
    a.call = 0
    this.burst(b.x, b.y, 13, '#ffed8d', 175)
    this.pitch(340, 0.22, 950, 0.045)
    this.say(a.learn === 1 ? this.theme.lines.seedEscaped : this.theme.lines.seedSlower, 1.4)
  }

  // ---- Acrobatic Locomotion Primitives (`brake`, `jump`, `takeOff`, `advanceMotion`) ----

  brake(room = Infinity): void {
    const a = this.actor
    const speed = Math.abs(a.vx)
    if (speed < 40) {
      a.vx = 0
      return
    }
    const face: 1 | -1 = a.vx >= 0 ? 1 : -1
    const slide = Number.isFinite(room) ? clamp((2 * room) / speed, 0.12, 0.21) : clamp(speed / 2150, 0.13, 0.2)
    const end = clamp(a.x + face * Math.min(room, speed * slide * 0.5), ...this.bounds(a.base))
    a.skid = { from: a.x, end, slide, start: this.T }
    a.face = face
    a.running = false
    this.skidsCompleted += 1
    this.burst(a.x + face * 24, a.y - 3, 5, '#ffe2a9', 77)
    this.pitch(173, 0.1, 84, 0.025)
  }

  jump(x: number, k: number): void {
    const a = this.actor
    const targetK = this.ledges[k] ? k : 0
    const end = clamp(x, ...this.bounds(targetK))
    const face: 1 | -1 = end >= a.x ? 1 : -1
    const duration = this.room ? 0.095 : Math.abs(a.vx) > 188 ? 0.104 : 0.145
    a.coil = { end, k: targetK, start: this.T, duration, carry: Math.max(0, a.vx * face) * face }
    a.face = face
    a.running = false
    a.react = -9
  }

  private takeOff(c: AcrobatCoil): void {
    const a = this.actor
    const dy = this.ledges[c.k].y - a.y
    const dx = c.end - a.x
    const arc = dy === 0 ? Math.min(78, 45 + Math.abs(dx) * 0.28) : dy > 0 ? 58 : Math.min(118, this.H * 0.14)
    const clearance = Math.min(a.y, this.ledges[c.k].y) - (48 + 109 * this.scaleM)
    const rise = this.room ? Math.min(arc, Math.max(4, clearance)) : arc
    const gravity = this.theme.locomotion.jumpGravity
    const v = Math.sqrt(2 * gravity * (Math.max(0, -dy) + rise))
    const t = (v + Math.sqrt(Math.max(0, v * v + 2 * gravity * dy))) / gravity
    a.jump = { x: c.end, k: c.k, t, startX: a.x, startY: a.y, v, age: 0 }
    a.coil = null
    a.vx = dx / t
    a.vy = -v
    a.base = -1
    this.burst(a.x - a.face * 14, a.y, 5, '#ffbf73', 85)
    this.pitch(285, 0.15, 500, 0.04)
  }

  private advanceMotion(dt: number): boolean {
    const a = this.actor
    if (a.skid) {
      const s = a.skid
      const age = this.T - s.start
      const f = Math.min(1, age / s.slide)
      a.x = s.from + (s.end - s.from) * f * (2 - f)
      a.vx = (2 * (s.end - s.from) * (1 - f)) / s.slide
      if (age >= s.slide * 0.34 && !s.dust) {
        s.dust = true
        this.burst(a.x + a.face * 28, a.y - 2, 4, '#ffdd9c', 68)
      }
      if (age >= s.slide + 0.09) {
        a.skid = null
        a.vx = 0
      }
      return true
    }
    if (a.coil) {
      const c = a.coil
      const t = this.T - c.start
      a.vx = c.carry * Math.max(0, 1 - t / c.duration)
      const dx = c.end - a.x
      a.x = clamp(a.x + Math.sign(dx) * Math.min(Math.abs(dx), Math.abs(a.vx) * dt), ...this.bounds(a.base))
      if (t >= c.duration) this.takeOff(c)
      return true
    }
    if (a.jump) {
      const j = a.jump
      j.age = Math.min(j.age + dt, j.t)
      const t = j.age
      a.x = j.startX + a.vx * t
      const gravity = this.theme.locomotion.jumpGravity
      a.y = j.startY - j.v * t + 0.5 * gravity * t * t
      a.vy = -j.v + gravity * t
      if (t >= j.t) {
        a.base = j.k
        a.y = this.ledges[j.k].y
        a.x = j.x
        a.land = this.T
        a.jump = null
        a.settle = this.room ? 0.10 : clamp(0.08 + a.vy * 0.000112, 0.12, 0.2)
        a.vx = clamp(a.vx * 0.21, -104, 104)
        a.vy = 0
        this.jumpsCompleted += 1
        this.visitedLedges.add(j.k)
        this.burst(a.x, a.y, Math.round(a.settle * 44), '#fdd089', 95)
        this.pitch(180, 0.11, 75, 0.045)
        this.checkSeedShock()
      }
      return true
    }
    if (a.settle) {
      const u = (this.T - a.land) / a.settle
      a.x = clamp(a.x + a.vx * dt, ...this.bounds(a.base))
      a.vx *= Math.max(0, 1 - dt * 23)
      if (u >= 1) {
        a.settle = 0
        a.vx = 0
      }
      return true
    }
    return false
  }

  // ---- Butterfly & Petals ----

  private flyTo(x: number, y: number, k: number, span: number, arc: number, wait = 0): void {
    if (!this.moth) return
    const from = { ...this.moth }
    this.flight = {
      from,
      x: clamp(x, 28, this.W - 28),
      y: clamp(y, 68, this.ledges[0].y - 54),
      k,
      start: this.T,
      span,
      arc,
      until: this.T + span + wait,
    }
  }

  private flutterAway(): void {
    if (!this.moth) return
    const k = this.actor.base === 1 ? 2 : this.actor.base === 2 && this.ledges[3] ? 3 : 1
    const l = this.ledges[k]
    this.flyTo(this.rng.range(l.a + 44, l.b - 44), l.y - 84, k, this.rng.range(1.1, 2.1), this.rng.range(54, 108), 0.35)
    this.dodgeUntil = this.T + 1.5
  }

  private butterflyRoute(): void {
    if (!this.moth) return
    const p = this.plan
    if (p?.hiding && this.rng.chance(0.7)) {
      this.flyTo(this.actor.x + (p.side ?? 1) * this.rng.range(55, 130), this.actor.y - this.rng.range(58, 102), this.actor.base, this.rng.range(1, 1.7), 60, 0.6)
      return
    }
    const candidates = this.ledges.map(l => l.id).filter(id => id !== this.moth!.k)
    const k = this.rng.chance(0.2) ? this.moth.k : candidates[Math.floor(this.rng.next() * candidates.length)]
    const l = this.ledges[k]
    const x = this.rng.range(l.a + 40, l.b - 40)
    this.flyTo(x, Math.max(66, l.y - this.rng.range(68, 118)), k, this.rng.range(1.25, 2.4), this.rng.range(36, 118), this.rng.range(0.4, 1.2))
  }

  private loosePetals(): void {
    if (this.conversationQuiet || this.calm) return
    for (let i = 0; i < (this.room ? 7 : 11); i++) {
      this.petals.push({
        x: this.tray.x,
        y: this.tray.y - 42,
        vx: this.rng.range(-200, 200),
        vy: this.rng.range(-300, -135),
        angle: this.rng.range(0, Math.PI * 2),
        life: this.rng.range(1.2, 2.2),
      })
    }
    if (this.moth) this.flyTo(this.tray.x, this.tray.y - 108, this.tray.base, 0.8, 48, 0.8)
  }

  private stepSenses(dt: number): void {
    const a = this.actor
    if (a.running || a.jump || a.coil || a.skid || a.settle || Math.abs(a.vx) > 9 || (a.tumble !== null && this.T - a.tumble < this.rollDuration)) {
      this.stillSince = this.T
    }
    this.energy = clamp(this.energy + dt * (a.running ? -0.15 : a.jump ? -0.1 : Math.abs(a.vx) > 12 ? -0.04 : 0.12), 0, 1)
    if (this.plan && ((!this.seed.flower && this.tray.soft) || this.grip || this.calm || this.T < a.call)) {
      this.stopPlay(0.25)
    }

    for (let i = this.petals.length - 1; i >= 0; i--) {
      const q = this.petals[i]
      q.life -= dt
      q.x += dt * (q.vx + Math.sin(q.angle) * 22)
      q.vx *= 1 - 0.5 * dt
      q.vy = Math.min(124, q.vy + dt * 310)
      q.y += q.vy * dt
      q.angle += dt * (2 + Math.abs(q.vx) * 0.03)
      if (q.life <= 0 || q.y > this.ledges[0].y) this.petals.splice(i, 1)
    }

    // Step butterfly flight
    if (this.calm || this.conversationQuiet) {
      this.moth = null
      this.flight = null
      return
    }
    if (!this.moth) {
      if (this.T < this.flyAt) return
      this.moth = { x: this.W * 0.52, y: this.H * 0.34, k: 2 }
      this.burst(this.moth.x, this.moth.y, 6, '#87edd9', 55)
    }
    if (this.flight?.pin) {
      if (this.plan?.freeze && this.T < this.plan.end) {
        this.moth.x = a.x - a.face * 14
        this.moth.y = a.y - 96 * this.scaleM + Math.sin(this.T * 5) * 1.5
        this.moth.k = a.base
        return
      }
      this.flutterAway()
    }
    if (!this.flight || this.T >= this.flight.until) this.butterflyRoute()
    const v = this.flight!
    const f = clamp((this.T - v.start) / v.span, 0, 1)
    const z = f * f * (3 - 2 * f)
    if (v.invite && this.plan?.freeze) {
      v.x = a.x - a.face * 14
      v.y = a.y - 96 * this.scaleM
      if (f >= 1) {
        v.pin = true
        this.plan.end = this.T + this.rng.range(1.6, 2.9)
        this.missCount = 0
        this.burst(v.x, v.y, 5, '#abfff4', 45)
        this.notice(this.theme.lines.butterfly, 1.6)
        this.pitch(960, 0.22, 1180, 0.025)
      }
    }
    const wave = v.invite ? Math.sin(Math.PI * f) : z
    this.moth.x = clamp(v.from.x + (v.x - v.from.x) * z + Math.sin(this.T * 4) * 14 * wave, 18, this.W - 18)
    this.moth.y = Math.max(62, v.from.y + (v.y - v.from.y) * z - v.arc * Math.sin(Math.PI * z) + Math.sin(this.T * 6) * 10 * wave)
    this.moth.k = z > 0.47 ? v.k : v.from.k

    if (this.plan?.kind === 'chase' && this.T >= this.dodgeUntil) {
      const near = Math.hypot(this.moth.x - a.x, this.moth.y - (a.y - 84))
      if (near < 56 && (a.running || a.jump || a.coil)) {
        this.missCount = Math.min(4, this.missCount + 1)
        this.burst(this.moth.x, this.moth.y, 6, '#99ffdc', 90)
        this.flutterAway()
        if (this.missCount > 1 || this.rng.chance(0.45)) {
          this.stopPlay(this.rng.range(0.18, 0.45))
          if (a.running && !a.skid) this.brake()
          if (this.missCount > 1) this.notice(this.theme.lines.teaseBusy, 1.4)
        }
      }
    }
  }

  // ---- Autonomous Game Selection (`chooseGame` & `playGoal`) ----

  private chooseGame(): void {
    const a = this.actor
    const opts: Array<{ kind: AcrobatGameKind; weight: number; cd: number; span: number; extra?: Partial<AcrobatPlan> }> = []
    const offer = (kind: AcrobatGameKind, weight: number, cd: number, span: number, extra?: Partial<AcrobatPlan>) => {
      if (weight <= 0 || this.T < (this.usedCooldowns[kind] ?? 0)) return
      let w = weight
      if (kind === this.requestKind) w *= 3.4
      if (this.lastKind === kind) w *= 0.14
      opts.push({ kind, weight: w, cd, span, extra })
    }

    const fresh = this.energy
    const nearMoth = Boolean(this.moth && Math.hypot(this.moth.x - a.x, this.moth.y - (a.y - 90)) < 220)

    if (this.moth) {
      offer('chase', (nearMoth ? 4.4 : 2.8) + fresh * 4.2, 1.0, this.rng.range(3.0, 5.8), {
        cut: this.rng.chance(0.55),
        leap: this.T + this.rng.range(0.2, 0.8),
      })
      if (this.T > this.perchAt && this.T - this.stillSince > 0.08 && Math.abs(a.vx) < 35 && this.lastKind !== 'hide') {
        offer('wait', 0.6 + this.missCount * 1.1 + (1 - fresh) * 1.8 + (nearMoth ? 1.2 : 0), 12, 3.0)
      }
    }

    if (this.T > this.hideAt) {
      for (const k of [1, 2]) {
        const l = this.ledges[k]
        const side: 1 | -1 = k === 1 ? 1 : -1
        const hideX = k === 1 ? l.a + 32 : l.b - 32
        const weight = this.theme.locomotion.hideWeight * (11 + this.missCount * 4) * (this.lastHideLedge === k ? 0.3 : 1)
        offer('hide', weight, 6.5, 5.8, { k, x: hideX, side })
      }
    }

    if (this.showToys) {
      offer('toy', 1.65 + fresh * 1.4, 7.5, 4.2, {
        toyKind: this.rng.chance(0.55) ? 'windmill' : 'doll',
      })
    }

    if (this.seed.flower) {
      const l = this.ledges[this.tray.base]
      const dir = this.tray.x - l.a > l.b - this.tray.x ? 1 : -1
      const x = clamp(this.tray.x - dir * 64, ...this.bounds(this.tray.base))
      offer('flower', 1.9 + (1 - fresh) * 1.8, 12, 5.6, { k: this.tray.base, x })
    }

    const l = this.ledges[a.base]
    const dir: 1 | -1 = l.b - a.x > a.x - l.a ? 1 : -1
    const space = dir > 0 ? l.b - a.x : a.x - l.a
    if (this.canRoll && space > 96) {
      offer('roll', this.theme.locomotion.rollWeight * (6 + fresh * 11), 7.5, 1.05, { dir, space })
    }

    if (this.moth && a.base === this.moth.k && nearMoth && space > 125) {
      const away: 1 | -1 = a.x > this.moth.x ? 1 : -1
      if ((away > 0 ? l.b - a.x : a.x - l.a) > 125) {
        offer('race', 3.4, 8.5, this.rng.range(1.6, 2.5), {
          k: a.base,
          x: clamp(a.x + away * this.rng.range(160, 340), ...this.bounds(a.base)),
        })
      }
    }

    // Encourage exciting multi-ledge vault up to top perch!
    if (this.ledges[3] && a.base !== 3 && !this.quietTyping) {
      const top = this.ledges[3]
      offer('race', 1.6 + fresh * 1.6, 6.0, 3.2, {
        k: 3,
        x: this.rng.range(top.a + 36, top.b - 36),
      })
    }

    offer('watch', 0.35 + (1 - fresh) * 2.2, 4.5, this.rng.range(0.7, 1.6))

    const total = opts.reduce((acc, o) => acc + o.weight, 0)
    let pick = this.rng.range(0, total)
    const chosen = opts.find(o => (pick -= o.weight) <= 0) ?? opts[0]
    if (!chosen) {
      this.restUntil = this.T + 0.3
      return
    }

    this.lastKind = chosen.kind
    if (chosen.kind === this.requestKind) this.requestKind = null
    this.usedCooldowns[chosen.kind] = this.T + chosen.cd
    const p: AcrobatPlan = { kind: chosen.kind, end: this.T + chosen.span, ...chosen.extra }
    this.plan = p

    if (p.kind === 'wait' && this.moth) {
      p.freeze = true
      this.perchAt = this.T + this.rng.range(16, 28)
      a.vx = 0
      a.face = this.moth.x < a.x ? -1 : 1
      this.flyTo(a.x - a.face * 14, a.y - 96 * this.scaleM, a.base, clamp(Math.hypot(this.moth.x - a.x, this.moth.y - a.y) / 420, 0.65, 1.8), 60, 0.25)
      if (this.flight) this.flight.invite = true
    } else if (p.kind === 'roll' && p.dir && p.space) {
      this.startRoll(p.dir, Math.min(84 * this.scaleM, p.space - 36))
    } else if (p.kind === 'race' && p.k !== undefined && p.x !== undefined) {
      if (p.k === 3) this.notice(this.theme.lines.perchHigh, 1.4)
      else this.notice(this.theme.lines.chase, 1.3)
      if (this.moth) this.flyTo(p.x, this.ledges[p.k].y - 92, p.k, 1.3, 38, 0.5)
    }
  }

  private playGoal(): { x?: number; k?: number; stop?: number; stay?: boolean } | null {
    const a = this.actor
    if (this.calm || this.grip || this.T < a.call || this.T < this.disturbUntil) return null
    if (!this.seed.flower && this.tray.soft && !this.plan && this.T < this.breakAt) return null
    if (!this.plan && this.T >= this.restUntil) this.chooseGame()
    const p = this.plan
    const stay = () => {
      a.vx = 0
      a.mode = 'roam'
      return { stay: true }
    }
    if (!p) return stay()

    if (p.hiding && this.T >= p.end - 0.28 && (p.look ?? 0) < 0.68) {
      p.want = 1
      p.check = p.end + 0.2
      if (this.T < p.end + 0.25) return stay()
    }
    if (this.T >= p.end) {
      if (p.hiding) {
        this.hideAt = this.T + this.rng.range(6, 12)
        this.missCount = 0
      }
      if (p.freeze && this.flight?.pin) this.flutterAway()
      this.stopPlay(this.rng.range(0.16, 0.48))
      return stay()
    }

    if (p.kind === 'roll' || p.kind === 'watch' || p.freeze) {
      if (p.kind === 'watch' && this.moth && Math.abs(this.moth.x - a.x) > 28) {
        a.face = this.moth.x >= a.x ? 1 : -1
      }
      return stay()
    }

    if (p.kind === 'chase') {
      if (!this.moth) {
        this.stopPlay()
        return stay()
      }
      const v = this.flight
      const lead = Boolean(p.cut && v && v.until > this.T + 0.25)
      const k = lead && v ? v.k : this.moth.k
      const x = clamp(lead && v ? v.x : this.moth.x, ...this.bounds(k))
      if (a.base === this.moth.k && Math.abs(this.moth.x - a.x) < 88 && Math.abs(this.moth.y - (a.y - 96)) < 84 && this.T > (p.leap ?? 0)) {
        p.leap = this.T + 1.6
        a.mode = 'roam'
        this.jump(this.moth.x, this.moth.k)
        return { stay: true }
      }
      if (k === a.base && Math.abs(a.x - x) < 32 && Math.abs(a.vx) < 90) {
        a.face = this.moth.x >= a.x ? 1 : -1
        p.ready = lead
        return stay()
      }
      p.ready = false
      return { x, k, stop: 20 }
    }

    if (p.kind === 'toy') {
      const targetK = p.toyKind === 'windmill' ? 2 : 1
      const targetX = p.toyKind === 'windmill' ? this.toys.millX : this.toys.dollX
      if (a.base !== targetK || Math.abs(a.x - targetX) > 36) {
        return { x: targetX, k: targetK, stop: 24 }
      }
      if (p.toyKind === 'windmill') {
        this.spinWindmill(-1)
      } else {
        this.nudgeDoll()
      }
      this.stopPlay(0.7)
      return stay()
    }

    if (p.kind === 'race' && p.x !== undefined && p.k !== undefined) {
      if (a.base === p.k && Math.abs(a.x - p.x) < 26 && Math.abs(a.vx) < 90) {
        this.stopPlay(0.25)
        a.face = a.face === 1 ? -1 : 1
        return stay()
      }
      return { x: p.x, k: p.k, stop: 14 }
    }

    if (p.k !== undefined && p.x !== undefined && (a.base !== p.k || Math.abs(a.x - p.x) > 14 || Math.abs(a.vx) > 108)) {
      return { x: p.x, k: p.k, stop: 3 }
    }

    if (p.kind === 'hide' && p.k !== undefined) {
      if (!p.hiding) {
        p.hiding = true
        p.end = this.T + this.rng.range(2.8, 4.6)
        p.check = this.T + this.rng.range(0.35, 0.72)
        p.look = 0.55
        p.want = 0
        p.peeks = 0
        p.rustle = this.T
        this.lastHideLedge = p.k
        a.face = p.side ?? 1
        a.until = this.T
        if (this.familiarSeekCount >= 2 && (!this.decoy || this.rng.chance(0.6))) {
          p.trick = true
          p.check = this.T + this.rng.range(0.85, 1.2)
          this.decoy = { k: 3 - p.k, at: this.T + 0.24 }
        }
      }
      if (this.T >= (p.check ?? 0)) {
        const fake = Boolean(p.trick && !p.peeks)
        p.want = (p.want ?? 0) > 0.55 ? 0 : fake ? 0.6 : this.rng.range(0.82, 1)
        p.check = this.T + (fake ? 0.36 : this.rng.range(0.45, 1.0))
        p.rustle = this.T
        if (p.want) p.peeks = (p.peeks ?? 0) + 1
      }
      return stay()
    }

    if (p.kind === 'flower') {
      if (!p.sniff) {
        p.sniff = this.T
        p.end = this.T + this.rng.range(1.4, 2.2)
        a.face = this.tray.x >= a.x ? 1 : -1
      }
      if (!p.examined && this.T - p.sniff > 0.62) {
        p.examined = true
        if (this.rng.chance(0.68)) {
          this.loosePetals()
          this.notice(this.theme.lines.sneeze, 1.4)
          a.react = this.T
          const hopX = a.x - a.face * 68
          const l = this.ledges[a.base]
          if (hopX > l.a + 36 && hopX < l.b - 36) {
            this.stopPlay(0.3)
            this.jump(hopX, a.base)
            return { stay: true }
          }
        } else {
          this.notice(this.theme.lines.examine, 1.6)
          a.react = this.T
        }
      }
      return stay()
    }

    return null
  }

  private targetForSeed(): [number, number] {
    const b = this.seed
    if (b.floor >= 0) return [b.x, b.floor === 99 ? this.tray.base : b.floor]
    let bestT = 2.0
    let bestK = 0
    let bestX = b.x
    for (const l of this.ledges) {
      const disc = b.vy * b.vy + 2 * BASE_GRAVITY * (l.y - SEED_RADIUS - b.y)
      if (disc < 0) continue
      const t = (Math.sqrt(disc) - b.vy) / BASE_GRAVITY
      let x = b.x + b.vx * t
      if (x > this.W - SEED_RADIUS) x = 2 * (this.W - SEED_RADIUS) - x
      if (x < SEED_RADIUS) x = 2 * SEED_RADIUS - x
      if (t >= 0 && t < bestT && x >= l.a && x <= l.b) {
        bestT = t
        bestX = x
        bestK = l.id
      }
    }
    return [bestX, bestK]
  }

  private stepActor(dt: number): void {
    const a = this.actor
    if (this.advanceMotion(dt) || this.calm || this.conversationQuiet) return

    if (a.dare && this.T >= a.dare.at) {
      const q = a.dare
      a.dare = null
      if (!this.calm && !this.grip && q.k === a.base && this.T >= a.stun && this.T >= a.call) {
        this.jump(q.x, q.k)
        a.next = this.T + 0.85
        return
      }
    }

    if (a.tumble !== null && this.T - a.tumble < this.rollDuration) {
      let u = (this.T - a.tumble) * (0.96 / this.rollDuration)
      const frames = [0.11, 0.11, 0.115, 0.12, 0.12, 0.125, 0.13, 0.13]
      const weights = [0.02, 0.08, 0.18, 0.24, 0.24, 0.16, 0.06, 0.02]
      let fraction = 0
      for (let i = 0; i < 8; i++) {
        fraction += weights[i] * clamp(u / frames[i], 0, 1)
        u -= frames[i]
      }
      a.x = clamp(a.rollFrom + a.face * a.rollLength * fraction, ...this.bounds(a.base))
      return
    }
    if (a.tumble !== null && this.T - a.tumble >= this.rollDuration) {
      a.tumble = null
    }

    if (this.pendingReaction) {
      this.playReaction()
      return
    }
    if (this.motion) {
      if (!this.motion.advance(a, dt, this.T)) {
        this.motion = null
        a.next = this.T + 1.8
      }
      return
    }
    if (this.pace) {
      this.stepPace(dt)
      return
    }
    if (this.kind !== 'apothecary' && this.T >= a.call) {
      // Stay clear of the reader and the props. Only an explicit ledge call
      // moves the courtier off his current footing. Other packs stay grounded.
      if (this.walkAvailable && this.T >= a.next && !this.quietTyping) {
        const [lo, hi] = this.paceBounds()
        const dir = a.x > (lo + hi) / 2 ? -1 : 1
        this.startPace(clamp(a.x + dir * this.rng.range(36, 92) * this.scaleM, lo, hi))
        a.next += this.rng.range(2.8, 5.8)
      }
      return
    }
    if (this.room && this.quietTyping && this.T >= a.next && this.T >= a.call) {
      if (a.base !== 1 && a.base !== 2) {
        const k = a.x < this.W / 2 ? 1 : 2
        this.jump(this.bounds(k)[k === 1 ? 1 : 0], k)
      } else {
        a.face = a.base === 1 ? 1 : -1
        a.vx = 0
      }
      return
    }
    if (this.T < a.stun || this.T < a.next) {
      a.vx = 0
      if (a.mode === 'catch' && this.seed.floor === a.base) a.face = this.seed.x >= a.x ? 1 : -1
      return
    }

    if (a.mode === 'catch' && this.T >= a.next) {
      const b = this.seed
      if (b.floor === a.base && b.floor >= 0 && b.floor !== 99 && Math.abs(a.x - b.x) < 88 && !this.grip) {
        const h = Math.max(135, b.y - this.tray.y + (a.pass ? 220 : 155))
        const v = Math.sqrt(2 * BASE_GRAVITY * h)
        const d = (v + Math.sqrt(Math.max(0, v * v + 2 * BASE_GRAVITY * (this.tray.y - SEED_RADIUS - b.y)))) / BASE_GRAVITY
        this.releaseSeed(b.x, b.y, ((this.tray.x - b.x) / d) * 1.04, -v)
        this.say(this.theme.lines.seedCaught, 1.4)
        a.pass = false
        this.pitch(400, 0.18, 830, 0.045)
        this.burst(a.x, a.y - 42, 10, '#ffdf6e', 130)
      }
      a.mode = 'watch'
      a.next = this.T + 0.3
      return
    }

    let [goal, k] = this.targetForSeed()
    const called = this.T < a.call
    const heldSeed = this.grip?.kind === 'seed'
    const inTray = this.seed.floor === 99
    const task = this.playGoal()
    if (task?.stay) return
    if (task && task.x !== undefined && task.k !== undefined) {
      goal = task.x
      k = task.k
    }

    // While user actively types, gently prefer upper shelves so composer cursor stays unobstructed
    if (this.quietTyping && k === 0 && !called) {
      k = a.x < this.W * 0.5 ? 1 : 2
      const l = this.ledges[k]
      goal = (l.a + l.b) * 0.5
    }

    if (called) {
      goal = a.tx
      k = a.tk
    } else if (heldSeed) {
      goal = this.seed.x
      k = a.base
    }

    let dx = goal - a.x
    let dist = Math.abs(dx)
    let dir: 1 | -1 = dx >= 0 ? 1 : -1
    const cautious = !task && !called && !heldSeed && a.learn >= 2 && this.seed.floor >= 0 && !inTray && dist < 190
    const mode = task ? 'roam' : called ? 'play' : heldSeed ? 'look' : inTray ? 'watch' : cautious ? 'quiet' : 'chase'
    const l = this.ledges[a.base]
    const speed = this.speed
    let stop = task?.stop ?? (called ? 10 : heldSeed ? 90 : inTray ? 105 : cautious ? 48 : 38)

    // Cross-ledge vaulting! (exact 2-bound wide gap logic from `别跑，它会听见.html`)
    if (k !== a.base && !heldSeed) {
      let edge = a.base === 0 ? clamp(goal - dir * Math.min(198, this.W * 0.25), 48, this.W - 48) : dir < 0 ? l.a + 32 : l.b - 32
      if (a.base === 0 && dist < Math.min(250, this.W * 0.34)) edge = a.x
      if (k === 0 && goal > l.a && goal < l.b) edge = l.a < this.W * 0.5 ? l.b - 34 : l.a + 34
      const canLaunch = Math.abs(edge - a.x) < 58 || dist < 135 || (a.base !== 0 && dist < Math.min(495, this.W * 0.76))
      if (canLaunch) {
        a.mode = mode === 'look' ? 'watch' : mode
        if (a.vx * dir < -185) {
          this.brake()
          return
        }
        if (a.base !== 0 && dist > Math.max(320, Math.min(475, this.W * 0.66)) && k !== 0) {
          this.jump(a.x + dir * Math.min(285, dist * 0.5), 0)
        } else {
          this.jump(goal - dir * stop * 0.84, k)
        }
        return
      }
      goal = edge
      dx = goal - a.x
      dist = Math.abs(dx)
      dir = dx >= 0 ? 1 : -1
      stop = 1
    }

    a.mode = mode === 'look' ? 'watch' : mode
    const fast = Math.abs(a.vx)
    const left = dist - stop
    if (fast > 204 && (dir * a.vx < 0 || (k === a.base && !cautious && !heldSeed && left <= fast * 0.102))) {
      this.brake(dir * a.vx < 0 ? Infinity : Math.max(0, left))
      return
    }

    const desired = dist > stop ? dir * Math.min(cautious ? 62 : heldSeed ? 144 : speed, Math.sqrt(2 * 1600 * (dist - stop))) : 0
    if (called && dist < 18) {
      a.call = 0
      a.next = this.T + 0.34
      this.burst(a.x, a.y - 46, 5, '#ffae8c', 90)
      this.say(this.theme.lines.caught, 0.9)
    }

    // Gentle tiptoe catch & pass of seed into tray once learned!
    if (!task && !called && !heldSeed && !inTray && a.base === this.seed.floor && Math.abs(this.seed.x - a.x) < 64 && Math.abs(this.seed.vx) < 65 && this.T > this.seed.lock) {
      if (a.learn < 2) {
        a.mode = 'chase'
        this.checkSeedShock()
        return
      }
      a.mode = 'catch'
      a.pass = this.tray.soft
      a.next = this.T + (a.pass ? 0.82 : 0.5)
      a.vx = 0
      a.face = this.seed.x >= a.x ? 1 : -1
      this.say(this.theme.lines.seedSlower, 0.95)
      return
    }

    const accel = (cautious ? 2550 : 1850) * dt
    a.vx += clamp(desired - a.vx, -accel, accel)
    if (Math.abs(a.vx) > 30) a.face = a.vx >= 0 ? 1 : -1
    else if (dist > 18) a.face = dir
    a.x = clamp(a.x + a.vx * dt, ...this.bounds(a.base))

    if (heldSeed && this.T > a.thought) {
      a.thought = this.T + 2.6
      this.say(this.theme.lines.examine, 1.1)
    }
  }

  lookOutOffset(p: AcrobatPlan): number {
    return (p.side ?? 1) * (-18 + (p.look ?? 0) * 26)
  }

  getCurtainTug(ledgeIdx: number): number {
    const h = this.hiding()
    const flick = h && h.k === ledgeIdx ? Math.max(0, 1 - (this.T - (h.rustle ?? 0)) * 2.5) : 0
    const age = this.decoy?.k === ledgeIdx && h?.trick ? this.T - this.decoy.at : -1
    return age >= 0 && age < 0.69
      ? Math.sin(age * 20) * Math.sin((age * Math.PI) / 0.69) * 9
      : flick * Math.sin((this.T - (h?.rustle ?? 0)) * 15) * 4.5
  }

  getDebugSnapshot(): AcrobatDebugSnapshot {
    return {
      time: this.T,
      viewport: { width: this.W, height: this.H },
      ledges: this.ledges.map(l => ({ ...l })),
      actor: {
        x: Math.round(this.actor.x),
        y: Math.round(this.actor.y),
        vx: Math.round(this.actor.vx),
        vy: Math.round(this.actor.vy),
        base: this.actor.base,
        face: this.actor.face,
        airborne: Boolean(this.actor.jump),
        coiling: Boolean(this.actor.coil),
        skidding: Boolean(this.actor.skid),
        rolling: Boolean(this.actor.tumble !== null && this.T - this.actor.tumble < this.rollDuration),
        running: this.actor.running,
        hiding: Boolean(this.hiding()),
        planKind: this.plan?.kind ?? null,
        speech: this.T < this.actor.until ? this.actor.text : '',
      },
      seed: {
        x: Math.round(this.seed.x),
        y: Math.round(this.seed.y),
        floor: this.seed.floor,
        flower: this.seed.flower,
      },
      tray: {
        x: Math.round(this.tray.x),
        y: Math.round(this.tray.y),
        base: this.tray.base,
        soft: this.tray.soft,
      },
      butterfly: this.moth ? { x: Math.round(this.moth.x), y: Math.round(this.moth.y), k: this.moth.k } : null,
      flowers: this.flowers,
      toys: {
        lampLit: this.toys.lampLit,
        millSpeed: Number(this.toys.millSpeed.toFixed(2)),
        dollAngle: Number(this.toys.dollAngle.toFixed(3)),
        hasCurtainShadow: this.hasCurtainShadow(),
      },
      stats: {
        jumpsCompleted: this.jumpsCompleted,
        skidsCompleted: this.skidsCompleted,
        rollsCompleted: this.rollsCompleted,
        maxVerticalSpanPx: Number.isFinite(this.minVisitedY) ? Math.round(this.maxVisitedY - this.minVisitedY) : 0,
        visitedLedges: [...this.visitedLedges].sort((a, b) => a - b),
      },
    }
  }
}
