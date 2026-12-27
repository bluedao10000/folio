import {
  ROOM_LAYOUT_VERSION,
  ROOM_RULES_VERSION,
  ROOM_SCHEMA_VERSION,
  type RoomPlacement,
  type RoomSnapshot,
  type RoomSupportMode,
  type RoomSurfaceId,
  type RoomThing,
  type RoomThingKind,
} from '../types'

/**
 * Logical apothecary room coordinates (1200 x 720).
 * Rendered responsively on desktop (full room) and mobile (panning camera / fitted stage).
 */
export const ROOM_WORLD_WIDTH = 1200
export const ROOM_WORLD_HEIGHT = 720
export const ROOM_FLOOR_Y = 612

export type SurfaceSpec = {
  id: RoomSurfaceId
  label: string
  x1: number
  x2: number
  y: number
  support: RoomSupportMode
  /** Walkable by Maomao. */
  walkable: boolean
  /** Default hang length for hanging supports. */
  defaultHangLength?: number
  /** Can accept standing or hanging things. */
  acceptsKinds: RoomThingKind[]
  /** Whether the surface can visually extend when crowded. */
  extendable?: boolean
}

export type CurtainPlaneSpec = {
  side: 'left' | 'right'
  /** Outer edge anchored to wall/shelf side. */
  anchorX: number
  /** Inner edge when fully drawn closed (open = 0). */
  closedInnerX: number
  /** Top and bottom Y bounds of the cloth panel that receives shadows. */
  topY: number
  bottomY: number
}

export type OcclusionBarrier = {
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  blocksWind: boolean
  blocksLight: boolean
}

export const APOTHECARY_SURFACES: Record<RoomSurfaceId, SurfaceSpec> = {
  desk: {
    id: 'desk',
    label: '药房长案',
    x1: 92,
    x2: 1108,
    y: ROOM_FLOOR_Y,
    support: 'standing',
    walkable: true,
    acceptsKinds: ['lamp', 'doll', 'windmill'],
  },
  'shelf-left': {
    id: 'shelf-left',
    label: '左木架',
    x1: 72,
    x2: 390,
    y: 410,
    support: 'standing',
    walkable: true,
    acceptsKinds: ['lamp', 'doll', 'windmill'],
    extendable: true,
  },
  'shelf-right': {
    id: 'shelf-right',
    label: '右木架',
    x1: 810,
    x2: 1128,
    y: 410,
    support: 'standing',
    walkable: true,
    acceptsKinds: ['lamp', 'doll', 'windmill'],
    extendable: true,
  },
  'hook-left': {
    id: 'hook-left',
    label: '左窗钩',
    x1: 270,
    x2: 430,
    y: 204,
    support: 'hanging',
    walkable: false,
    defaultHangLength: 92,
    acceptsKinds: ['doll', 'lamp', 'windmill'],
  },
  'hook-right': {
    id: 'hook-right',
    label: '右窗钩',
    x1: 770,
    x2: 930,
    y: 204,
    support: 'hanging',
    walkable: false,
    defaultHangLength: 92,
    acceptsKinds: ['doll', 'lamp', 'windmill'],
  },
  'curtain-left': {
    id: 'curtain-left',
    label: '左帘杆',
    x1: 118,
    x2: 266,
    y: 188,
    support: 'hanging',
    walkable: false,
    defaultHangLength: 112,
    acceptsKinds: ['doll', 'lamp', 'windmill'],
  },
  'curtain-right': {
    id: 'curtain-right',
    label: '右帘杆',
    x1: 934,
    x2: 1082,
    y: 188,
    support: 'hanging',
    walkable: false,
    defaultHangLength: 112,
    acceptsKinds: ['doll', 'lamp', 'windmill'],
  },
  'beam-rope': {
    id: 'beam-rope',
    label: '横梁绳',
    x1: 446,
    x2: 754,
    y: 136,
    support: 'hanging',
    walkable: false,
    defaultHangLength: 88,
    acceptsKinds: ['doll', 'lamp', 'windmill'],
  },
}

export const APOTHECARY_SURFACE_LIST: SurfaceSpec[] = Object.values(APOTHECARY_SURFACES)

export const APOTHECARY_CURTAINS: Record<'left' | 'right', CurtainPlaneSpec> = {
  left: {
    side: 'left',
    anchorX: 54,
    closedInnerX: 256,
    topY: 162,
    bottomY: 406,
  },
  right: {
    side: 'right',
    anchorX: 1146,
    closedInnerX: 944,
    topY: 162,
    bottomY: 406,
  },
}

/** Heavy side herb cabinets block cross-wind at lower desk edges. */
export const APOTHECARY_BARRIERS: OcclusionBarrier[] = [
  { id: 'cabinet-left', x1: 0, y1: 420, x2: 72, y2: ROOM_FLOOR_Y, blocksWind: true, blocksLight: true },
  { id: 'cabinet-right', x1: 1128, y1: 420, x2: 1200, y2: ROOM_FLOOR_Y, blocksWind: true, blocksLight: true },
]

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

export function surfacePoint(placement: RoomPlacement): { anchorX: number; anchorY: number; bodyX: number; bodyY: number } {
  const spec = APOTHECARY_SURFACES[placement.surfaceId] ?? APOTHECARY_SURFACES.desk
  const u = clamp(placement.u, 0.04, 0.96)
  const anchorX = spec.x1 + (spec.x2 - spec.x1) * u
  const anchorY = spec.y
  if (spec.support === 'hanging') {
    const hang = clamp(placement.hangLength ?? spec.defaultHangLength ?? 92, 54, 165)
    return { anchorX, anchorY, bodyX: anchorX, bodyY: anchorY + hang }
  }
  return { anchorX, anchorY, bodyX: anchorX, bodyY: anchorY - 34 }
}

/**
 * Find the closest valid placement for a world (x, y) drop point.
 * - Snaps cleanly onto hooks/rods when released near them.
 * - Falls under gravity onto the nearest shelf or desk underneath when released in midair.
 */
export function resolveDropPlacement(
  x: number,
  y: number,
  kind: RoomThingKind,
  existingThings: readonly RoomThing[],
  ignoreInstanceId?: string,
): RoomPlacement {
  const clampedX = clamp(x, 60, ROOM_WORLD_WIDTH - 60)
  const clampedY = clamp(y, 90, ROOM_FLOOR_Y + 24)

  // 1. Check direct snap onto hanging hooks / rods / beam rope if dropped near their anchor or hang band
  let bestHang: { spec: SurfaceSpec; u: number; dist: number; hangLength: number } | null = null
  for (const spec of APOTHECARY_SURFACE_LIST) {
    if (spec.support !== 'hanging' || !spec.acceptsKinds.includes(kind)) continue
    const nearX = clamp(clampedX, spec.x1, spec.x2)
    const dx = clampedX - nearX
    const idealBodyY = spec.y + (spec.defaultHangLength ?? 92)
    const dyAnchor = clampedY - spec.y
    const dyBody = clampedY - idealBodyY
    const dy = Math.abs(dyAnchor) < Math.abs(dyBody) ? dyAnchor : dyBody
    const dist = Math.hypot(dx, dy)
    if (Math.abs(dx) <= 44 && clampedY >= spec.y - 42 && clampedY <= spec.y + 155 && dist < 84) {
      if (!bestHang || dist < bestHang.dist) {
        const u = clamp((nearX - spec.x1) / Math.max(1, spec.x2 - spec.x1), 0.08, 0.92)
        const hangLength = clamp(clampedY - spec.y, 64, 132)
        bestHang = { spec, u, dist, hangLength: clampedY > spec.y + 42 ? hangLength : (spec.defaultHangLength ?? 92) }
      }
    }
  }
  if (bestHang) {
    const u = spreadUOnSurface(bestHang.spec, bestHang.u, existingThings, ignoreInstanceId)
    return {
      surfaceId: bestHang.spec.id,
      u,
      support: 'hanging',
      hangLength: bestHang.hangLength,
    }
  }

  // 2. Otherwise settle under gravity onto the highest walkable surface at or below y (or slightly above)
  const standingCandidates: Array<{ spec: SurfaceSpec; u: number; score: number }> = []
  for (const spec of APOTHECARY_SURFACE_LIST) {
    if (spec.support !== 'standing' || !spec.acceptsKinds.includes(kind)) continue
    if (clampedX < spec.x1 - 24 || clampedX > spec.x2 + 24) continue
    // Allow dropping slightly below a shelf lip (within 42px) to snap onto that shelf
    if (clampedY <= spec.y + 42) {
      const dropDist = Math.abs(spec.y - clampedY)
      const u = clamp((clampedX - spec.x1) / Math.max(1, spec.x2 - spec.x1), 0.06, 0.94)
      standingCandidates.push({ spec, u, score: dropDist })
    }
  }
  standingCandidates.sort((a, b) => a.score - b.score)
  const chosen = standingCandidates[0] ?? {
    spec: APOTHECARY_SURFACES.desk,
    u: clamp((clampedX - APOTHECARY_SURFACES.desk.x1) / (APOTHECARY_SURFACES.desk.x2 - APOTHECARY_SURFACES.desk.x1), 0.06, 0.94),
    score: 0,
  }
  const u = spreadUOnSurface(chosen.spec, chosen.u, existingThings, ignoreInstanceId)
  return {
    surfaceId: chosen.spec.id,
    u,
    support: 'standing',
  }
}

/** Gently nudges u away from already-placed items on the same surface so nothing stacks invisibly. */
export function spreadUOnSurface(
  spec: SurfaceSpec,
  preferredU: number,
  existingThings: readonly RoomThing[],
  ignoreInstanceId?: string,
): number {
  const span = Math.max(1, spec.x2 - spec.x1)
  const minGapU = clamp(68 / span, 0.06, 0.34)
  const occupied = existingThings
    .filter(t => t.instanceId !== ignoreInstanceId && t.placement.surfaceId === spec.id)
    .map(t => t.placement.u)

  const fits = (u: number) => occupied.every(other => Math.abs(other - u) >= minGapU)
  const start = clamp(preferredU, 0.06, 0.94)
  if (fits(start)) return start

  for (let step = 1; step <= 14; step++) {
    const delta = step * (minGapU * 0.65)
    for (const dir of [1, -1]) {
      const candidate = clamp(start + dir * delta, 0.06, 0.94)
      if (fits(candidate)) return candidate
    }
  }
  return start
}

/**
 * Create a lively, immediately playable starter room for Maomao:
 * - One lit firefly lamp on the right-center desk/shelf casting real light toward the left curtain.
 * - One slightly crooked grass doll hanging on the left window hook right in the light path (instant live shadow on curtain!).
 * - One folded paper windmill on the right shelf ready to flick and blow wind across the room!
 * Every starter object has its own unique instanceId & craftId and persists independently.
 */
export function createStarterRoomSnapshot(assetKey: string, nowMs = Date.now()): RoomSnapshot {
  const lamp: RoomThing = {
    instanceId: 'starter-lamp-1',
    kind: 'lamp',
    craftId: 'starter:lamp:1',
    materials: ['lamp', 'doll'],
    trim: 'doll',
    crooked: false,
    wings: false,
    crease: 0.15,
    helped: false,
    lit: true,
    facing: -1,
    placement: {
      surfaceId: 'shelf-left',
      u: 0.88,
      support: 'standing',
    },
    locked: false,
    createdAt: nowMs,
    updatedAt: nowMs,
    version: 1,
  }

  const doll: RoomThing = {
    instanceId: 'starter-doll-1',
    kind: 'doll',
    craftId: 'starter:doll:1',
    materials: ['doll', 'lamp'],
    trim: 'lamp',
    crooked: true,
    wings: false,
    crease: 0.32,
    helped: false,
    lit: false,
    facing: 1,
    placement: {
      surfaceId: 'curtain-left',
      u: 0.84,
      support: 'hanging',
      hangLength: 108,
    },
    locked: false,
    createdAt: nowMs,
    updatedAt: nowMs,
    version: 1,
  }

  const windmill: RoomThing = {
    instanceId: 'starter-windmill-1',
    kind: 'windmill',
    craftId: 'starter:windmill:1',
    materials: ['windmill', 'doll'],
    trim: 'doll',
    crooked: false,
    wings: false,
    crease: 0.1,
    helped: false,
    lit: false,
    facing: -1,
    placement: {
      surfaceId: 'shelf-right',
      u: 0.24,
      support: 'standing',
    },
    locked: false,
    createdAt: nowMs,
    updatedAt: nowMs,
    version: 1,
  }

  return {
    schemaVersion: ROOM_SCHEMA_VERSION,
    layoutVersion: ROOM_LAYOUT_VERSION,
    rulesVersion: ROOM_RULES_VERSION,
    assetKey,
    revision: 1,
    lastOpId: 'init',
    lastLeftAt: 0,
    leaveBatchId: '',
    lastAppliedLeaveBatchId: '',
    things: [lamp, doll, windmill],
    links: [],
    traces: [
      {
        traceId: 'trace-starter-lamp-ring',
        kind: 'lamp-ring',
        target: { kind: 'surface', surfaceId: 'shelf-left', u: 0.88 },
        intensity: 0.45,
        createdAt: nowMs,
      },
    ],
    craft: null,
    curtains: {
      leftOpen: 0.08,
      rightOpen: 0.12,
    },
    habits: {
      shadowPlay: 0.35,
      windPlay: 0.25,
      curtainHide: 0.3,
      crafting: 0.2,
      tidying: 0.15,
      interruptions: 0,
    },
    updatedAt: nowMs,
  }
}

/** Deterministic counterfactual fixture matching Section 5.2 of the handover spec. */
export function createShadowScenarioSnapshot(assetKey: string, nowMs = Date.now()): RoomSnapshot {
  const base = createStarterRoomSnapshot(assetKey, nowMs)
  base.things = [
    {
      ...base.things[0],
      instanceId: 'lamp-L',
      craftId: 'scenario:lamp:L',
      lit: true,
      placement: { surfaceId: 'shelf-left', u: 0.9, support: 'standing' },
    },
    {
      ...base.things[1],
      instanceId: 'doll-D',
      craftId: 'scenario:doll:D',
      placement: { surfaceId: 'curtain-left', u: 0.82, support: 'hanging', hangLength: 108 },
    },
    {
      ...base.things[2],
      instanceId: 'windmill-W',
      craftId: 'scenario:windmill:W',
      facing: -1,
      placement: { surfaceId: 'desk', u: 0.42, support: 'standing' },
    },
  ]
  base.curtains = { leftOpen: 0, rightOpen: 0.1 }
  return base
}
