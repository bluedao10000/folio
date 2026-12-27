import {
  APOTHECARY_SURFACES,
  clamp,
  createStarterRoomSnapshot,
  spreadUOnSurface,
} from '../content/apothecary'
import {
  MAX_ROOM_THINGS,
  MAX_ROOM_TRACES,
  REVISIT_THRESHOLD_MS,
  ROOM_LAYOUT_VERSION,
  ROOM_RULES_VERSION,
  ROOM_SCHEMA_VERSION,
  cloneSnapshot,
  describeRoomThing,
  isValidSurfaceId,
  isValidThingKind,
  type CraftMatSnapshot,
  type RoomGlimpseSummary,
  type RoomLink,
  type RoomLinkEndpoint,
  type RoomSnapshot,
  type RoomSurfaceId,
  type RoomThing,
  type RoomThingKind,
  type RoomTrace,
  type RoomTraceKind,
} from '../types'
import { canAddRoomLink } from './physics'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function sanitizeEndpoint(raw: unknown, validThingIds: ReadonlySet<string>): RoomLinkEndpoint | null {
  if (!isRecord(raw)) return null
  if (raw.kind === 'thing') {
    const instanceId = typeof raw.instanceId === 'string' ? raw.instanceId : ''
    const socket = raw.socket === 'top' || raw.socket === 'side' || raw.socket === 'base' ? raw.socket : null
    if (!instanceId || !socket || !validThingIds.has(instanceId)) return null
    return { kind: 'thing', instanceId, socket }
  }
  if (raw.kind === 'anchor') {
    if (!isValidSurfaceId(raw.surfaceId)) return null
    const u = typeof raw.u === 'number' && Number.isFinite(raw.u) ? clamp(raw.u, 0.04, 0.96) : 0.5
    return { kind: 'anchor', surfaceId: raw.surfaceId, u }
  }
  return null
}

function sanitizeThing(raw: unknown, nowMs: number): RoomThing | null {
  if (!isRecord(raw)) return null
  const instanceId = typeof raw.instanceId === 'string' && raw.instanceId.trim() ? raw.instanceId.trim().slice(0, 80) : ''
  if (!instanceId || !isValidThingKind(raw.kind)) return null
  const placementRaw = isRecord(raw.placement) ? raw.placement : {}
  const surfaceId: RoomSurfaceId = isValidSurfaceId(placementRaw.surfaceId) ? placementRaw.surfaceId : 'desk'
  const spec = APOTHECARY_SURFACES[surfaceId]
  const u = typeof placementRaw.u === 'number' && Number.isFinite(placementRaw.u) ? clamp(placementRaw.u, 0.04, 0.96) : 0.5
  const hangLength =
    spec.support === 'hanging'
      ? clamp(
          typeof placementRaw.hangLength === 'number' && Number.isFinite(placementRaw.hangLength)
            ? placementRaw.hangLength
            : (spec.defaultHangLength ?? 92),
          54,
          165,
        )
      : undefined
  const trim = isValidThingKind(raw.trim) ? raw.trim : undefined
  const materials: [RoomThingKind, RoomThingKind?] = trim ? [raw.kind, trim] : [raw.kind]

  return {
    instanceId,
    kind: raw.kind,
    craftId: typeof raw.craftId === 'string' && raw.craftId ? raw.craftId.slice(0, 80) : `legacy:${instanceId}`,
    materials,
    trim,
    crooked: Boolean(raw.crooked),
    wings: Boolean(raw.wings),
    crease: typeof raw.crease === 'number' && Number.isFinite(raw.crease) ? clamp(raw.crease, 0, 1) : 0,
    helped: Boolean(raw.helped),
    lit: raw.kind === 'lamp' ? Boolean(raw.lit) : false,
    facing: raw.facing === -1 ? -1 : 1,
    placement: {
      surfaceId,
      u,
      support: spec.support,
      ...(hangLength !== undefined ? { hangLength } : {}),
    },
    locked: Boolean(raw.locked),
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt > 0 ? raw.createdAt : nowMs,
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : nowMs,
    version: typeof raw.version === 'number' && Number.isSafeInteger(raw.version) && raw.version > 0 ? raw.version : 1,
  }
}

function sanitizeCraft(raw: unknown): CraftMatSnapshot | null {
  if (!isRecord(raw) || !raw.active) return null
  if (!isValidThingKind(raw.want)) return null
  const order = Array.isArray(raw.order) ? raw.order.filter(isValidThingKind).slice(0, 2) : []
  const uniqueOrder: RoomThingKind[] = []
  for (const k of order) {
    if (!uniqueOrder.includes(k)) uniqueOrder.push(k)
  }
  const craftId = typeof raw.craftId === 'string' && raw.craftId ? raw.craftId.slice(0, 80) : 'craft-restored'
  return {
    active: true,
    want: raw.want,
    order: uniqueOrder,
    helped: Boolean(raw.helped),
    wings: Boolean(raw.wings),
    pranked: Boolean(raw.pranked),
    craftId,
  }
}

function isValidTraceKind(value: unknown): value is RoomTraceKind {
  return (
    value === 'lamp-ring' ||
    value === 'hook-wear' ||
    value === 'ribbon-scuff' ||
    value === 'herb-dust' ||
    value === 'craft-mark'
  )
}

/**
 * Validates and migrates a raw JSON snapshot into a safe RoomSnapshot.
 * Returns null if the data is fatally malformed (so storage can preserve the original file and start fresh).
 */
export function parseRoomSnapshot(raw: unknown, expectedAssetKey: string, nowMs = Date.now()): RoomSnapshot | null {
  if (!isRecord(raw)) return null
  if (typeof raw.schemaVersion !== 'number' || raw.schemaVersion < 1 || raw.schemaVersion > ROOM_SCHEMA_VERSION) {
    return null
  }
  if (raw.assetKey !== expectedAssetKey) return null
  if (!Array.isArray(raw.things)) return null

  const seenIds = new Set<string>()
  const seenCraftIds = new Set<string>()
  const things: RoomThing[] = []
  for (const item of raw.things) {
    if (things.length >= MAX_ROOM_THINGS) break
    const clean = sanitizeThing(item, nowMs)
    if (!clean) continue
    if (seenIds.has(clean.instanceId) || seenCraftIds.has(clean.craftId)) continue
    seenIds.add(clean.instanceId)
    seenCraftIds.add(clean.craftId)
    things.push(clean)
  }

  const links: RoomLink[] = []
  if (Array.isArray(raw.links)) {
    const seenLinkIds = new Set<string>()
    for (const item of raw.links) {
      if (!isRecord(item)) continue
      const linkId = typeof item.linkId === 'string' && item.linkId ? item.linkId.slice(0, 80) : ''
      if (!linkId || seenLinkIds.has(linkId)) continue
      const from = sanitizeEndpoint(item.from, seenIds)
      const to = sanitizeEndpoint(item.to, seenIds)
      if (!from || !to) continue
      if (!canAddRoomLink(links, from, to)) continue
      seenLinkIds.add(linkId)
      links.push({
        linkId,
        from,
        to,
        restLength: typeof item.restLength === 'number' && Number.isFinite(item.restLength) ? clamp(item.restLength, 48, 420) : 140,
        createdBy: item.createdBy === 'maomao' ? 'maomao' : 'player',
        createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : nowMs,
      })
    }
  }

  const traces: RoomTrace[] = []
  if (Array.isArray(raw.traces)) {
    const seenTraceIds = new Set<string>()
    for (const item of raw.traces) {
      if (traces.length >= MAX_ROOM_TRACES) break
      if (!isRecord(item) || !isValidTraceKind(item.kind)) continue
      const traceId = typeof item.traceId === 'string' && item.traceId ? item.traceId.slice(0, 80) : ''
      if (!traceId || seenTraceIds.has(traceId)) continue
      const targetRaw = item.target
      if (!isRecord(targetRaw)) continue
      if (targetRaw.kind === 'thing') {
        const instanceId = typeof targetRaw.instanceId === 'string' ? targetRaw.instanceId : ''
        if (!seenIds.has(instanceId)) continue
        seenTraceIds.add(traceId)
        traces.push({
          traceId,
          kind: item.kind,
          target: { kind: 'thing', instanceId },
          intensity: typeof item.intensity === 'number' && Number.isFinite(item.intensity) ? clamp(item.intensity, 0.1, 1) : 0.4,
          createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : nowMs,
        })
      } else if (targetRaw.kind === 'surface' && isValidSurfaceId(targetRaw.surfaceId)) {
        const u = typeof targetRaw.u === 'number' && Number.isFinite(targetRaw.u) ? clamp(targetRaw.u, 0.04, 0.96) : 0.5
        seenTraceIds.add(traceId)
        traces.push({
          traceId,
          kind: item.kind,
          target: { kind: 'surface', surfaceId: targetRaw.surfaceId, u },
          intensity: typeof item.intensity === 'number' && Number.isFinite(item.intensity) ? clamp(item.intensity, 0.1, 1) : 0.4,
          createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : nowMs,
        })
      }
    }
  }

  const curtainsRaw = isRecord(raw.curtains) ? raw.curtains : {}
  const habitsRaw = isRecord(raw.habits) ? raw.habits : {}
  const revision = typeof raw.revision === 'number' && Number.isSafeInteger(raw.revision) && raw.revision >= 1 ? raw.revision : 1

  return {
    schemaVersion: ROOM_SCHEMA_VERSION,
    layoutVersion: ROOM_LAYOUT_VERSION,
    rulesVersion: ROOM_RULES_VERSION,
    assetKey: expectedAssetKey,
    revision,
    lastOpId: typeof raw.lastOpId === 'string' ? raw.lastOpId.slice(0, 80) : '',
    lastLeftAt: typeof raw.lastLeftAt === 'number' && Number.isFinite(raw.lastLeftAt) && raw.lastLeftAt >= 0 ? raw.lastLeftAt : 0,
    leaveBatchId: typeof raw.leaveBatchId === 'string' ? raw.leaveBatchId.slice(0, 80) : '',
    lastAppliedLeaveBatchId: typeof raw.lastAppliedLeaveBatchId === 'string' ? raw.lastAppliedLeaveBatchId.slice(0, 80) : '',
    things: things.length > 0 ? things : createStarterRoomSnapshot(expectedAssetKey, nowMs).things,
    links,
    traces,
    craft: sanitizeCraft(raw.craft),
    curtains: {
      leftOpen: typeof curtainsRaw.leftOpen === 'number' && Number.isFinite(curtainsRaw.leftOpen) ? clamp(curtainsRaw.leftOpen, 0, 1) : 0.08,
      rightOpen: typeof curtainsRaw.rightOpen === 'number' && Number.isFinite(curtainsRaw.rightOpen) ? clamp(curtainsRaw.rightOpen, 0, 1) : 0.12,
    },
    habits: {
      shadowPlay: typeof habitsRaw.shadowPlay === 'number' && Number.isFinite(habitsRaw.shadowPlay) ? clamp(habitsRaw.shadowPlay, 0, 1) : 0.35,
      windPlay: typeof habitsRaw.windPlay === 'number' && Number.isFinite(habitsRaw.windPlay) ? clamp(habitsRaw.windPlay, 0, 1) : 0.25,
      curtainHide: typeof habitsRaw.curtainHide === 'number' && Number.isFinite(habitsRaw.curtainHide) ? clamp(habitsRaw.curtainHide, 0, 1) : 0.3,
      crafting: typeof habitsRaw.crafting === 'number' && Number.isFinite(habitsRaw.crafting) ? clamp(habitsRaw.crafting, 0, 1) : 0.2,
      tidying: typeof habitsRaw.tidying === 'number' && Number.isFinite(habitsRaw.tidying) ? clamp(habitsRaw.tidying, 0, 1) : 0.15,
      interruptions: typeof habitsRaw.interruptions === 'number' && Number.isFinite(habitsRaw.interruptions) ? Math.max(0, Math.floor(habitsRaw.interruptions)) : 0,
      lastFavoriteKind: isValidThingKind(habitsRaw.lastFavoriteKind) ? habitsRaw.lastFavoriteKind : undefined,
      lastNook: habitsRaw.lastNook === 'left' || habitsRaw.lastNook === 'right' ? habitsRaw.lastNook : undefined,
    },
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) && raw.updatedAt > 0 ? raw.updatedAt : nowMs,
  }
}

/** Add or merge a surface/item trace without exceeding MAX_ROOM_TRACES. */
export function recordRoomTrace(snapshot: RoomSnapshot, trace: Omit<RoomTrace, 'traceId'>, traceId: string): void {
  const target = trace.target
  if (target.kind === 'surface') {
    const existing = snapshot.traces.find(
      t =>
        t.kind === trace.kind &&
        t.target.kind === 'surface' &&
        t.target.surfaceId === target.surfaceId &&
        Math.abs(t.target.u - target.u) < 0.06,
    )
    if (existing) {
      existing.intensity = clamp(existing.intensity + trace.intensity * 0.45, 0.1, 1)
      existing.createdAt = trace.createdAt
      return
    }
  } else {
    const existing = snapshot.traces.find(
      t =>
        t.kind === trace.kind &&
        t.target.kind === 'thing' &&
        t.target.instanceId === target.instanceId,
    )
    if (existing) {
      existing.intensity = clamp(existing.intensity + trace.intensity * 0.45, 0.1, 1)
      existing.createdAt = trace.createdAt
      return
    }
  }

  snapshot.traces.push({ ...trace, traceId })
  if (snapshot.traces.length > MAX_ROOM_TRACES) {
    snapshot.traces.splice(0, snapshot.traces.length - MAX_ROOM_TRACES)
  }
}

export type RevisitOutcome = {
  applied: boolean
  changeKind: 'none' | 'finish_craft' | 'tie_thread' | 'gentle_adjust' | 'surface_trace'
  summary: string
  snapshot: RoomSnapshot
}

/**
 * Single-flight revisit simulation upon returning after >= 90s away.
 * Rules from handover doc:
 * - Short leave (< 90s) or clock rollback (nowMs < lastLeftAt) => NO change.
 * - Already applied for this leaveBatchId => idempotent NO-OP.
 * - At most ONE gentle, believable change per leave batch.
 * - NEVER deletes existing items, NEVER overwrites old crafted items, NEVER turns off a player's lit lamp, NEVER moves locked items.
 */
export function applyRevisitIfEligible(
  input: RoomSnapshot,
  nowMs: number,
  options?: { forceWalk?: boolean },
): RevisitOutcome {
  const snapshot = cloneSnapshot(input)
  const batchId = options?.forceWalk ? `walk:${nowMs}` : snapshot.leaveBatchId
  if (!batchId) {
    return { applied: false, changeKind: 'none', summary: '', snapshot }
  }
  if (!options?.forceWalk && snapshot.lastAppliedLeaveBatchId === batchId) {
    return { applied: false, changeKind: 'none', summary: '', snapshot }
  }
  const elapsed = options?.forceWalk
    ? REVISIT_THRESHOLD_MS + 60_000
    : snapshot.lastLeftAt > 0
      ? nowMs - snapshot.lastLeftAt
      : 0

  // Guard against clock rollback & short leaves
  if (elapsed < REVISIT_THRESHOLD_MS) {
    return { applied: false, changeKind: 'none', summary: '', snapshot }
  }

  snapshot.lastAppliedLeaveBatchId = batchId
  snapshot.updatedAt = nowMs

  // Priority 1: If a half-made craft sat on the bamboo mat, Maomao finishes it cleanly into a NEW unique instanceId
  if (snapshot.craft && snapshot.craft.active && snapshot.craft.order.length >= 1) {
    const first = snapshot.craft.order[0]
    const allKinds: RoomThingKind[] = ['windmill', 'lamp', 'doll']
    const second =
      snapshot.craft.order[1] ??
      (snapshot.craft.want !== first ? snapshot.craft.want : allKinds.find(k => k !== first)!)
    const craftId = snapshot.craft.craftId || `revisit:${batchId}`

    if (!snapshot.things.some(t => t.craftId === craftId) && snapshot.things.length < MAX_ROOM_THINGS) {
      const targetSurface: RoomSurfaceId =
        first === 'doll' ? 'hook-right' : first === 'lamp' ? 'shelf-right' : 'desk'
      const spec = APOTHECARY_SURFACES[targetSurface]
      const u = spreadUOnSurface(spec, 0.62, snapshot.things)
      const created: RoomThing = {
        instanceId: `crafted-${first}-${nowMs.toString(36)}`,
        kind: first,
        craftId,
        materials: [first, second],
        trim: second,
        crooked: snapshot.craft.pranked,
        wings: snapshot.craft.wings,
        crease: 0.25,
        helped: snapshot.craft.helped,
        lit: first === 'lamp',
        facing: 1,
        placement: {
          surfaceId: targetSurface,
          u,
          support: spec.support,
          ...(spec.support === 'hanging' ? { hangLength: spec.defaultHangLength ?? 92 } : {}),
        },
        locked: false,
        createdAt: nowMs,
        updatedAt: nowMs,
        version: 1,
      }
      snapshot.things.push(created)
      recordRoomTrace(
        snapshot,
        {
          kind: 'craft-mark',
          target: { kind: 'thing', instanceId: created.instanceId },
          intensity: 0.5,
          createdAt: nowMs,
        },
        `trace:revisit:${batchId}`,
      )
      snapshot.craft = null
      snapshot.revision += 1
      snapshot.lastOpId = `revisit:${batchId}`
      return {
        applied: true,
        changeKind: 'finish_craft',
        summary: `趁你不在，把竹垫上的${describeRoomThing(created)}收尾摆好了。`,
        snapshot,
      }
    }
    snapshot.craft = null
  }

  // Priority 2: Tie a removable red thread from an unlocked hanging doll to a nearby hook (if not already linked)
  const freeDoll = snapshot.things.find(
    t =>
      t.kind === 'doll' &&
      !t.locked &&
      t.placement.support === 'hanging' &&
      !snapshot.links.some(
        l =>
          (l.from.kind === 'thing' && l.from.instanceId === t.instanceId) ||
          (l.to.kind === 'thing' && l.to.instanceId === t.instanceId),
      ),
  )
  if (freeDoll) {
    const anchorSurface: RoomSurfaceId = freeDoll.placement.surfaceId.includes('left') ? 'hook-left' : 'hook-right'
    const from: RoomLinkEndpoint = { kind: 'thing', instanceId: freeDoll.instanceId, socket: 'side' }
    const to: RoomLinkEndpoint = { kind: 'anchor', surfaceId: anchorSurface, u: 0.5 }
    if (canAddRoomLink(snapshot.links, from, to)) {
      snapshot.links.push({
        linkId: `link-revisit-${batchId}`,
        from,
        to,
        restLength: 168,
        createdBy: 'maomao',
        createdAt: nowMs,
      })
      snapshot.revision += 1
      snapshot.lastOpId = `revisit:${batchId}`
      return {
        applied: true,
        changeKind: 'tie_thread',
        summary: '给草偶多系了一根可解开的红线，风一吹就会跟着点头。',
        snapshot,
      }
    }
  }

  // Priority 3: Gently nudge an unlocked borrowable item along its shelf (NEVER turning off a lit lamp or touching locked items)
  const borrowable = snapshot.things.find(t => !t.locked && t.placement.support === 'standing')
  if (borrowable) {
    const spec = APOTHECARY_SURFACES[borrowable.placement.surfaceId]
    const nextU = spreadUOnSurface(
      spec,
      clamp(borrowable.placement.u + (borrowable.placement.u > 0.5 ? -0.14 : 0.14), 0.12, 0.88),
      snapshot.things,
      borrowable.instanceId,
    )
    borrowable.placement = { ...borrowable.placement, u: nextU }
    borrowable.updatedAt = nowMs
    borrowable.version += 1
    recordRoomTrace(
      snapshot,
      {
        kind: borrowable.kind === 'lamp' ? 'lamp-ring' : 'herb-dust',
        target: { kind: 'surface', surfaceId: borrowable.placement.surfaceId, u: nextU },
        intensity: 0.35,
        createdAt: nowMs,
      },
      `trace:revisit:${batchId}`,
    )
    snapshot.revision += 1
    snapshot.lastOpId = `revisit:${batchId}`
    return {
      applied: true,
      changeKind: 'gentle_adjust',
      summary: `顺手把${describeRoomThing(borrowable)}往亮处挪了半寸。`,
      snapshot,
    }
  }

  // Priority 4: Leave a subtle surface trace (e.g. herb dust or warm lamp ring) without disturbing locked items
  const litLamp = snapshot.things.find(t => t.kind === 'lamp' && t.lit)
  if (litLamp) {
    recordRoomTrace(
      snapshot,
      {
        kind: 'lamp-ring',
        target: { kind: 'surface', surfaceId: litLamp.placement.surfaceId, u: litLamp.placement.u },
        intensity: 0.4,
        createdAt: nowMs,
      },
      `trace:revisit:${batchId}`,
    )
    snapshot.revision += 1
    snapshot.lastOpId = `revisit:${batchId}`
    return {
      applied: true,
      changeKind: 'surface_trace',
      summary: '萤灯一直亮着，案面上留了一圈暖痕。',
      snapshot,
    }
  }

  return { applied: false, changeKind: 'none', summary: '', snapshot }
}

/** Derive a tiny, safe glimpse summary for the person page anchor (never runs full simulation in chat). */
export function deriveRoomGlimpseSummary(snapshot: RoomSnapshot): RoomGlimpseSummary {
  const sorted = [...snapshot.things].sort((a, b) => {
    const aCrafted = a.craftId.startsWith('starter:') ? 0 : 1
    const bCrafted = b.craftId.startsWith('starter:') ? 0 : 1
    if (aCrafted !== bCrafted) return bCrafted - aCrafted
    return b.updatedAt - a.updatedAt
  })
  const featured = sorted[0] ?? null
  return {
    assetKey: snapshot.assetKey,
    revision: snapshot.revision,
    thingCount: snapshot.things.length,
    featuredThing: featured
      ? {
          instanceId: featured.instanceId,
          kind: featured.kind,
          trim: featured.trim,
          crooked: featured.crooked,
          wings: featured.wings,
          lit: featured.lit,
          label: describeRoomThing(featured),
        }
      : null,
    updatedAt: snapshot.updatedAt,
  }
}
