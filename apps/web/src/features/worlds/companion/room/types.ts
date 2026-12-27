export const ROOM_SCHEMA_VERSION = 1
export const ROOM_LAYOUT_VERSION = 1
export const ROOM_RULES_VERSION = 1

export const ROOM_SUPPORTED_ASSET_KEYS = new Set([
  'apothecary-diaries-s3-2026/maomao',
])

export const REVISIT_THRESHOLD_MS = 90_000
export const MAX_ROOM_THINGS = 24
export const MAX_ROOM_TRACES = 48
export const MAX_WIND_DEPTH = 2
export const MAX_LINK_STRETCH_RATIO = 1.65

export type RoomThingKind = 'lamp' | 'doll' | 'windmill'

export type RoomSurfaceId =
  | 'desk'
  | 'shelf-left'
  | 'shelf-right'
  | 'hook-left'
  | 'hook-right'
  | 'curtain-left'
  | 'curtain-right'
  | 'beam-rope'

export type RoomSupportMode = 'standing' | 'hanging'

export type RoomPlacement = {
  surfaceId: RoomSurfaceId
  /** Normalized 0..1 position along the surface span (hooks use 0.5). */
  u: number
  /** Visual support mode derived from surface capability & object kind. */
  support: RoomSupportMode
  /** Vertical drop length in world units when hanging. */
  hangLength?: number
}

export type RoomThing = {
  instanceId: string
  kind: RoomThingKind
  /** Idempotency key for crafted objects; starter items use deterministic keys. */
  craftId: string
  /** Ordering of materials used to craft this object: [primary, trim]. */
  materials: [RoomThingKind, RoomThingKind?]
  /** Optional hanging charm/trim inherited from second craft material. */
  trim?: RoomThingKind
  /** User-facing display nuance (e.g., handcrafted traits). */
  crooked: boolean
  /** Butterfly embroidery earned when butterfly visits the craft mat. */
  wings: boolean
  /** Subtle fold crease / handcrafted mark. */
  crease: number
  /** Whether the user helped craft it. */
  helped: boolean
  /** Lamp active light state; unused for non-lamps. */
  lit: boolean
  /** Facing / blade direction (+1 right, -1 left). */
  facing: 1 | -1
  /** Persistent placement on a room surface. */
  placement: RoomPlacement
  /** When true, Maomao respects player placement and never borrows or relocates it. */
  locked: boolean
  /** Creation timestamp (ms). */
  createdAt: number
  /** Last touched/interacted timestamp (ms). */
  updatedAt: number
  /** Per-item monotonic version. */
  version: number
}

export type RoomSocketKind = 'top' | 'side' | 'base'

export type RoomLinkEndpoint =
  | { kind: 'thing'; instanceId: string; socket: RoomSocketKind }
  | { kind: 'anchor'; surfaceId: RoomSurfaceId; u: number }

export type RoomLink = {
  linkId: string
  from: RoomLinkEndpoint
  to: RoomLinkEndpoint
  restLength: number
  createdBy: 'player' | 'maomao'
  createdAt: number
}

export type RoomTraceKind =
  | 'lamp-ring'
  | 'hook-wear'
  | 'ribbon-scuff'
  | 'herb-dust'
  | 'craft-mark'

export type RoomTrace = {
  traceId: string
  kind: RoomTraceKind
  /** Item-bound traces travel with instanceId; surface-bound traces stay on the surface. */
  target:
    | { kind: 'thing'; instanceId: string }
    | { kind: 'surface'; surfaceId: RoomSurfaceId; u: number }
  intensity: number
  createdAt: number
}

export type CraftMatSnapshot = {
  active: boolean
  want: RoomThingKind
  order: RoomThingKind[]
  helped: boolean
  wings: boolean
  pranked: boolean
  craftId: string
}

export type RoomHabits = {
  shadowPlay: number
  windPlay: number
  curtainHide: number
  crafting: number
  tidying: number
  interruptions: number
  lastFavoriteKind?: RoomThingKind
  lastNook?: 'left' | 'right'
}

export type CurtainState = {
  leftOpen: number // 0 = drawn closed (receives full shadow), 1 = pulled open
  rightOpen: number
}

export type RoomSnapshot = {
  schemaVersion: number
  layoutVersion: number
  rulesVersion: number
  assetKey: string
  revision: number
  lastOpId: string
  lastLeftAt: number
  leaveBatchId: string
  lastAppliedLeaveBatchId: string
  things: RoomThing[]
  links: RoomLink[]
  traces: RoomTrace[]
  craft: CraftMatSnapshot | null
  curtains: CurtainState
  habits: RoomHabits
  updatedAt: number
}

export type RoomGlimpseSummary = {
  assetKey: string
  revision: number
  thingCount: number
  featuredThing: {
    instanceId: string
    kind: RoomThingKind
    trim?: RoomThingKind
    crooked: boolean
    wings: boolean
    lit: boolean
    label: string
  } | null
  updatedAt: number
}

export type RoomCapabilities = {
  sound: boolean
  reducedMotion: boolean
  canReset: boolean
  platform: 'web' | 'ios'
  /** Test-only flag enabled on loopback or unit tests. */
  debugControls?: boolean
}

export type RoomCommitPayload = {
  opId: string
  baseRevision: number
  reason:
    | 'place'
    | 'toggle'
    | 'lock'
    | 'link'
    | 'unlink'
    | 'craft'
    | 'curtain'
    | 'trace'
    | 'revisit'
    | 'leave'
    | 'maomao'
  snapshot: RoomSnapshot
}

export type RoomCommitAck =
  | { ok: true; revision: number; opId: string }
  | { ok: false; conflict: true; snapshot: RoomSnapshot }
  | { ok: false; conflict: false; error: string; memoryOnly?: boolean }

export type RoomPerceptionEvent =
  | { type: 'shadow_appeared'; lampId: string; casterId: string; curtainSide: 'left' | 'right'; scale: number }
  | { type: 'shadow_moved'; lampId: string; casterId: string; curtainSide: 'left' | 'right'; delta: number }
  | { type: 'shadow_vanished'; lampId: string; casterId: string; reason: 'lamp_off' | 'occluded' | 'moved_away' | 'removed' }
  | { type: 'wind_gust'; sourceId: string; dir: 1 | -1; strength: number; causeId: string }
  | { type: 'doll_swaying'; dollId: string; amplitude: number }
  | { type: 'object_snatched'; instanceId: string; fromPhase: 'reach' | 'carry' | 'play' }
  | { type: 'curtain_moved'; side: 'left' | 'right'; open: number }
  | { type: 'craft_ready'; craftId: string }
  | { type: 'butterfly_near'; x: number; y: number }

export type ProjectedShadow = {
  id: string
  lampId: string
  casterId: string
  casterKind: RoomThingKind
  curtainSide: 'left' | 'right'
  /** Center X/Y in world coordinates on the curtain plane. */
  x: number
  y: number
  /** Projection scale (bigger when lamp is close to caster). */
  scale: number
  /** Tilt / sway angle in radians inherited from caster. */
  angle: number
  /** Sharpness / opacity 0..1. */
  opacity: number
  /** Whether clipped partially by curtain opening. */
  visibleRatio: number
}

export type MaomaoGoalKind =
  | 'rest'
  | 'watch_shadow'
  | 'nudge_doll'
  | 'peek_curtain'
  | 'borrow_lamp'
  | 'spin_windmill'
  | 'tie_thread'
  | 'craft_work'
  | 'chase_paper'
  | 'patrol'

export type MaomaoPhase =
  | 'idle'
  | 'walk'
  | 'reach'
  | 'carry'
  | 'act'
  | 'peek'
  | 'surprised'
  | 'roll'

export type MaomaoState = {
  x: number
  y: number
  vx: number
  vy: number
  surfaceId: RoomSurfaceId
  facing: 1 | -1
  phase: MaomaoPhase
  goal: {
    kind: MaomaoGoalKind
    targetId?: string
    targetSurface?: RoomSurfaceId
    targetU?: number
    side?: 'left' | 'right'
    startedAt: number
    expiresAt: number
  } | null
  /** Instance ID Maomao is physically holding (NEVER overlaps with player-held item). */
  holdingId: string | null
  /** Instance ID Maomao is currently telegraphing a reach toward. */
  reachingId: string | null
  reachProgress: number
  energy: number
  speech: string
  speechUntil: number
  /** Short-term memory of last observed shadow to motivate recreating it. */
  rememberedShadow: {
    casterId: string
    curtainSide: 'left' | 'right'
    at: number
  } | null
  /** Cooldowns per goal kind (in sim seconds). */
  cooldowns: Partial<Record<MaomaoGoalKind, number>>
  /** Peek state when hiding behind left/right curtain. */
  peekSide: 'left' | 'right' | null
  peekAmount: number
  /** Last interruption timestamp (sim seconds). */
  interruptedUntil: number
  /** Squash/stretch animation cue. */
  squash: number
  /** Animation phase timer (seconds). */
  animTime: number
}

export type DynamicBodyState = {
  instanceId: string
  /** Current world coordinates (includes hanging sway or drag position). */
  x: number
  y: number
  /** Pendulum angle (rad) & angular velocity (rad/s) for hanging items. */
  angle: number
  angVel: number
  /** Ribbon flutter phase/amplitude (standing dolls still flutter ribbons in wind!). */
  ribbonFlutter: number
  /** Windmill rotor angle & spin velocity (rad/s). */
  spinAngle: number
  spinVel: number
  /** Last wind causeId applied to prevent perpetual windmill feedback loops. */
  lastWindCauseId: string
  lastWindDepth: number
  /** Active wind direction emitted by this windmill. */
  windDir: 1 | -1
  windStrength: number
  /** Soft glow pulse phase. */
  glowPulse: number
  /** Spark effect end time (sim seconds) for lamp-trimmed charms. */
  sparksUntil: number
}

export type LoosePaper = {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  vAngle: number
  life: number
  causeId: string
}

export type PaperSwallow = {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  life: number
}

export type ButterflyState = {
  x: number
  y: number
  vx: number
  vy: number
  targetX: number
  targetY: number
  wingPhase: number
  perchedThingId: string | null
  luredToMat: boolean
}

export type SeedTrayState = {
  trayX: number
  traySurface: RoomSurfaceId
  soft: boolean
  seedX: number
  seedY: number
  seedVx: number
  seedVy: number
  bloomed: boolean
  bloomCount: number
}

export type CraftBitRuntime = {
  kind: RoomThingKind
  x: number
  y: number
  vx: number
  vy: number
  placed: boolean
  heldBy: 'none' | 'player' | 'maomao'
  aimedAtMat: boolean
  banUntil: number
}

export type CraftRuntimeState = CraftMatSnapshot & {
  matX: number
  matY: number
  bits: CraftBitRuntime[]
  workProgress: number
  working: boolean
  focusKind: RoomThingKind | null
  waitUntil: number
}

export type RoomDebugSnapshot = {
  simTime: number
  revision: number
  thingCount: number
  shadows: ProjectedShadow[]
  maomao: {
    x: number
    y: number
    phase: MaomaoPhase
    goal: MaomaoGoalKind | null
    holdingId: string | null
    reachingId: string | null
    speech: string
  }
  linksCount: number
  tracesCount: number
  craftActive: boolean
  activeWindSources: Array<{ id: string; spinVel: number; windStrength: number }>
  recentEvents: RoomPerceptionEvent[]
}

export function isRoomSupportedAssetKey(assetKey: string | null | undefined): boolean {
  return Boolean(assetKey && ROOM_SUPPORTED_ASSET_KEYS.has(assetKey))
}

export function isValidThingKind(value: unknown): value is RoomThingKind {
  return value === 'lamp' || value === 'doll' || value === 'windmill'
}

export function isValidSurfaceId(value: unknown): value is RoomSurfaceId {
  return (
    value === 'desk' ||
    value === 'shelf-left' ||
    value === 'shelf-right' ||
    value === 'hook-left' ||
    value === 'hook-right' ||
    value === 'curtain-left' ||
    value === 'curtain-right' ||
    value === 'beam-rope'
  )
}

export function thingKindLabel(kind: RoomThingKind): string {
  switch (kind) {
    case 'lamp':
      return '萤灯'
    case 'doll':
      return '草偶'
    case 'windmill':
      return '纸风车'
  }
}

export function describeRoomThing(thing: Pick<RoomThing, 'kind' | 'trim' | 'crooked' | 'wings' | 'lit'>): string {
  const base = thingKindLabel(thing.kind)
  const parts: string[] = []
  if (thing.wings) parts.push('绣蝶')
  if (thing.crooked) parts.push('微歪的')
  if (thing.kind === 'lamp' && thing.lit) parts.push('亮着的')
  const trimNote = thing.trim ? `·配${thingKindLabel(thing.trim)}` : ''
  return `${parts.join('')}${base}${trimNote}`
}

export function cloneSnapshot(snapshot: RoomSnapshot): RoomSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as RoomSnapshot
}
