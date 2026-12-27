import {
  APOTHECARY_CURTAINS,
  APOTHECARY_SURFACE_LIST,
  ROOM_FLOOR_Y,
  clamp,
} from '../content/apothecary'
import { getCurtainBounds } from '../core/physics'
import { ApothecaryRoomEngine } from '../core/room-engine'
import type {
  RoomCommitPayload,
  RoomDebugSnapshot,
  RoomSnapshot,
  RoomSurfaceId,
  RoomThing,
  RoomThingKind,
} from '../types'
import {
  ApothecaryCanvas,
  RoomSoundSynth,
  loadSpriteSheet,
  type CompanionSpriteSheet,
} from './ApothecaryCanvas'

export type StageUiState = {
  selectedThing: RoomThing | null
  linkingFromId: string | null
  hasLinkOnSelected: boolean
  craftActive: boolean
  soundEnabled: boolean
  reducedMotion: boolean
  things: RoomThing[]
  toast: string
}

type PointerGesture =
  | {
      kind: 'thing'
      pointerId: number
      instanceId: string
      startClientX: number
      startClientY: number
      lastWorldX: number
      lastWorldY: number
      dragging: boolean
    }
  | {
      kind: 'bit'
      pointerId: number
      bitKind: RoomThingKind
      startClientX: number
      startClientY: number
      lastWorldX: number
      lastWorldY: number
      lastTime: number
      vx: number
      vy: number
      dragging: boolean
    }
  | {
      kind: 'curtain'
      pointerId: number
      side: 'left' | 'right'
      startClientX: number
    }
  | {
      kind: 'pan'
      pointerId: number
      lastClientX: number
      moved: boolean
    }

export class RoomStageController {
  readonly engine: ApothecaryRoomEngine
  private renderer: ApothecaryCanvas
  private canvas: HTMLCanvasElement
  private sound = new RoomSoundSynth()
  private rafId = 0
  private lastFrameMs = 0
  private paused = false
  private destroyed = false
  private selectedThingId: string | null = null
  private linkingFromId: string | null = null
  private gesture: PointerGesture | null = null
  private activePointers = new Set<number>()
  private toastText = ''
  private toastTimer = 0
  private onUiChange?: (state: StageUiState) => void
  private resizeObserver: ResizeObserver | null = null

  constructor(options: {
    canvas: HTMLCanvasElement
    assetKey: string
    snapshot?: RoomSnapshot
    seed?: number
    reducedMotion?: boolean
    soundEnabled?: boolean
    spriteUrl?: string
    fallbackUrl?: string
    onCommit?: (payload: RoomCommitPayload) => void
    onUiChange?: (state: StageUiState) => void
  }) {
    this.canvas = options.canvas
    this.onUiChange = options.onUiChange
    this.sound.setEnabled(Boolean(options.soundEnabled))

    this.engine = new ApothecaryRoomEngine({
      assetKey: options.assetKey,
      snapshot: options.snapshot,
      seed: options.seed,
      reducedMotion: options.reducedMotion,
      callbacks: {
        onCommit: payload => {
          options.onCommit?.(payload)
          this.emitUi()
        },
        onSound: kind => this.sound.play(kind),
        onToast: msg => this.showToast(msg),
      },
    })

    this.renderer = new ApothecaryCanvas(this.canvas)
    const rect = this.canvas.parentElement?.getBoundingClientRect() ?? this.canvas.getBoundingClientRect()
    this.renderer.resize(rect.width || window.innerWidth, rect.height || window.innerHeight)

    if (options.spriteUrl) {
      void this.loadArt(options.spriteUrl, options.fallbackUrl)
    }

    this.bindEvents()
    this.emitUi()
    this.startLoop()
  }

  async loadArt(spriteUrl: string, fallbackUrl?: string): Promise<void> {
    try {
      const sheet = await loadSpriteSheet(spriteUrl, false)
      if (!this.destroyed) this.renderer.setSpriteSheet(sheet)
    } catch {
      if (fallbackUrl && !this.destroyed) {
        try {
          const fallback = await loadSpriteSheet(fallbackUrl, true)
          if (!this.destroyed) this.renderer.setSpriteSheet(fallback)
        } catch {
          /* Keep clean painted fallback silhouette */
        }
      }
    }
  }

  setSpriteSheet(sheet: CompanionSpriteSheet | null): void {
    this.renderer.setSpriteSheet(sheet)
  }

  replaceSnapshot(snapshot: RoomSnapshot): void {
    this.engine.replaceSnapshot(snapshot)
    if (this.selectedThingId && !snapshot.things.some(t => t.instanceId === this.selectedThingId)) {
      this.selectedThingId = null
    }
    this.linkingFromId = null
    this.renderer.setSelection(this.selectedThingId, null)
    this.emitUi()
  }

  focusThing(instanceId: string | null): void {
    if (!instanceId) return
    const body = this.engine.getBodies().get(instanceId)
    if (!body) return
    this.selectedThingId = instanceId
    this.renderer.setSelection(instanceId, this.linkingFromId)
    this.renderer.focusWorldX(body.x, true)
    this.emitUi()
  }

  selectThing(instanceId: string | null): void {
    this.selectedThingId = instanceId
    this.linkingFromId = null
    this.renderer.setSelection(instanceId, null)
    if (instanceId) {
      const body = this.engine.getBodies().get(instanceId)
      if (body) this.renderer.focusWorldX(body.x, false)
    }
    this.emitUi()
  }

  interactSelected(): void {
    if (!this.selectedThingId) return
    this.sound.unlock()
    this.engine.interactThing(this.selectedThingId)
    this.emitUi()
  }

  toggleSelectedLock(): void {
    if (!this.selectedThingId) return
    this.sound.unlock()
    const locked = this.engine.toggleLock(this.selectedThingId)
    this.showToast(locked ? '已定好位置，猫猫不会擅自挪动它' : '允许猫猫顺手借来玩')
    this.emitUi()
  }

  moveSelectedToSurface(surfaceId: RoomSurfaceId): void {
    if (!this.selectedThingId) return
    this.sound.unlock()
    this.engine.placeThingOnSurface(this.selectedThingId, surfaceId, 0.5)
    const body = this.engine.getBodies().get(this.selectedThingId)
    if (body) this.renderer.focusWorldX(body.x, false)
    this.emitUi()
  }

  beginOrToggleLinkSelected(): void {
    if (!this.selectedThingId) return
    this.sound.unlock()
    const snap = this.engine.getSnapshot()
    const hasLink = snap.links.some(
      l =>
        (l.from.kind === 'thing' && l.from.instanceId === this.selectedThingId) ||
        (l.to.kind === 'thing' && l.to.instanceId === this.selectedThingId),
    )
    if (hasLink) {
      this.engine.disconnectLinksForThing(this.selectedThingId)
      this.linkingFromId = null
      this.renderer.setSelection(this.selectedThingId, null)
      this.showToast('已解开红线')
      this.emitUi()
      return
    }
    if (this.linkingFromId === this.selectedThingId) {
      this.linkingFromId = null
      this.renderer.setSelection(this.selectedThingId, null)
      this.emitUi()
      return
    }
    this.linkingFromId = this.selectedThingId
    this.renderer.setSelection(this.selectedThingId, this.linkingFromId)
    this.showToast('再点另一件物件或窗钩，就能系上红线')
    this.emitUi()
  }

  startCraft(): void {
    this.sound.unlock()
    if (this.engine.getCraft()?.active) {
      this.engine.unpickCraftMat()
    } else {
      this.engine.startCraft()
      this.renderer.focusWorldX(590, false)
    }
    this.emitUi()
  }

  triggerWalkRevisit(): void {
    this.sound.unlock()
    const outcome = this.engine.processRevisit({ forceWalk: true })
    if (!outcome.applied) {
      this.showToast('刚回来，屋里还是原来的模样')
    }
    this.emitUi()
  }

  setSoundEnabled(value: boolean): void {
    this.sound.setEnabled(value)
    this.emitUi()
  }

  setReducedMotion(value: boolean): void {
    this.engine.setReducedMotion(value)
    this.emitUi()
  }

  pause(): void {
    this.paused = true
    this.cancelGesture()
    if (this.rafId) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }
  }

  resume(): void {
    if (this.destroyed || !this.paused) return
    this.paused = false
    this.lastFrameMs = 0
    this.startLoop()
  }

  markLeaving(): void {
    this.cancelGesture()
    this.engine.markLeavingRoom()
  }

  processRevisit(): void {
    this.engine.processRevisit()
    this.emitUi()
  }

  getDebugSnapshot(): RoomDebugSnapshot {
    return this.engine.getDebugSnapshot()
  }

  destroy(): void {
    this.destroyed = true
    this.pause()
    this.unbindEvents()
    if (this.toastTimer) window.clearTimeout(this.toastTimer)
  }

  // ---- Loop ----

  private startLoop(): void {
    if (this.rafId || this.paused || this.destroyed) return
    const tick = (now: number) => {
      if (this.paused || this.destroyed) return
      const dt = this.lastFrameMs ? Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000)) : 1 / 60
      this.lastFrameMs = now
      this.engine.step(dt)
      this.renderer.render(this.engine, dt)
      this.rafId = requestAnimationFrame(tick)
    }
    this.rafId = requestAnimationFrame(tick)
  }

  private showToast(message: string): void {
    this.toastText = message
    if (this.toastTimer) window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => {
      this.toastText = ''
      this.emitUi()
    }, 2800)
    this.emitUi()
  }

  private emitUi(): void {
    if (!this.onUiChange) return
    const snap = this.engine.getSnapshot()
    const selectedThing = this.selectedThingId
      ? snap.things.find(t => t.instanceId === this.selectedThingId) ?? null
      : null
    const hasLinkOnSelected = Boolean(
      selectedThing &&
        snap.links.some(
          l =>
            (l.from.kind === 'thing' && l.from.instanceId === selectedThing.instanceId) ||
            (l.to.kind === 'thing' && l.to.instanceId === selectedThing.instanceId),
        ),
    )
    this.onUiChange({
      selectedThing,
      linkingFromId: this.linkingFromId,
      hasLinkOnSelected,
      craftActive: Boolean(this.engine.getCraft()?.active),
      soundEnabled: this.sound.isEnabled(),
      reducedMotion: false,
      things: snap.things,
      toast: this.toastText,
    })
  }

  // ---- Pointer / Touch Gesture Disambiguation ----

  private onPointerDown = (ev: PointerEvent): void => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return
    this.sound.unlock()
    this.activePointers.add(ev.pointerId)

    // Multi-touch cancels an active drag cleanly back to origin (Handover Doc Section 4.4)
    if (this.activePointers.size > 1) {
      this.cancelGesture()
      return
    }

    const world = this.renderer.screenToWorld(ev.clientX, ev.clientY)

    // 1. If waiting for second endpoint of a red-thread link, connect to tapped thing or hook!
    if (this.linkingFromId) {
      const targetThing = this.hitTestThing(world.x, world.y)
      if (targetThing && targetThing.instanceId !== this.linkingFromId) {
        const ok = this.engine.connectLink(
          { kind: 'thing', instanceId: this.linkingFromId, socket: 'side' },
          { kind: 'thing', instanceId: targetThing.instanceId, socket: 'side' },
        )
        this.showToast(ok ? '已用红线连在一起，扯动一头试试！' : '这两处暂时不能再系红线')
        this.linkingFromId = null
        this.renderer.setSelection(this.selectedThingId, null)
        this.emitUi()
        return
      }
      const hookSurface = this.hitTestHangingHook(world.x, world.y)
      if (hookSurface) {
        const ok = this.engine.connectLink(
          { kind: 'thing', instanceId: this.linkingFromId, socket: 'side' },
          { kind: 'anchor', surfaceId: hookSurface.surfaceId, u: hookSurface.u },
        )
        this.showToast(ok ? '红线已系到挂钩上' : '这里暂时不能再系红线')
        this.linkingFromId = null
        this.renderer.setSelection(this.selectedThingId, null)
        this.emitUi()
        return
      }
      // Tapping empty space cancels linking cleanly
      this.linkingFromId = null
      this.renderer.setSelection(this.selectedThingId, null)
      this.emitUi()
    }

    // 2. Hit test craft bits or craft mat first (when active)
    const craft = this.engine.getCraft()
    if (craft?.active) {
      for (const bit of craft.bits) {
        if (bit.placed) continue
        if (Math.hypot(world.x - bit.x, world.y - bit.y) < 34) {
          this.canvas.setPointerCapture?.(ev.pointerId)
          this.gesture = {
            kind: 'bit',
            pointerId: ev.pointerId,
            bitKind: bit.kind,
            startClientX: ev.clientX,
            startClientY: ev.clientY,
            lastWorldX: world.x,
            lastWorldY: world.y,
            lastTime: performance.now(),
            vx: 0,
            vy: 0,
            dragging: false,
          }
          return
        }
      }
      if (Math.abs(world.x - craft.matX) < 66 && Math.abs(world.y - (ROOM_FLOOR_Y - 24)) < 40) {
        this.engine.unpickCraftMat()
        this.emitUi()
        return
      }
    }

    // 3. Hit test placed room objects
    const hitThing = this.hitTestThing(world.x, world.y)
    if (hitThing) {
      this.canvas.setPointerCapture?.(ev.pointerId)
      this.selectedThingId = hitThing.instanceId
      this.renderer.setSelection(hitThing.instanceId, null)
      this.gesture = {
        kind: 'thing',
        pointerId: ev.pointerId,
        instanceId: hitThing.instanceId,
        startClientX: ev.clientX,
        startClientY: ev.clientY,
        lastWorldX: world.x,
        lastWorldY: world.y,
        dragging: false,
      }
      this.emitUi()
      return
    }

    // 4. Hit test curtain edge handle to draw curtain open/closed
    const hitCurtain = this.hitTestCurtainEdge(world.x, world.y)
    if (hitCurtain) {
      this.canvas.setPointerCapture?.(ev.pointerId)
      this.gesture = {
        kind: 'curtain',
        pointerId: ev.pointerId,
        side: hitCurtain,
        startClientX: ev.clientX,
      }
      return
    }

    // 5. Hit test golden seed tray
    const st = this.engine.getSeedTray()
    if (Math.abs(world.x - st.trayX) < 58 && Math.abs(world.y - (ROOM_FLOOR_Y - 12)) < 32) {
      if (st.bloomed) this.engine.tossSeed()
      else this.engine.flipTray()
      return
    }

    // 6. Otherwise pan camera on narrow viewports or clear selection
    this.canvas.setPointerCapture?.(ev.pointerId)
    this.gesture = {
      kind: 'pan',
      pointerId: ev.pointerId,
      lastClientX: ev.clientX,
      moved: false,
    }
  }

  private onPointerMove = (ev: PointerEvent): void => {
    const g = this.gesture
    if (!g || g.pointerId !== ev.pointerId) return
    const world = this.renderer.screenToWorld(ev.clientX, ev.clientY)

    if (g.kind === 'thing') {
      const dist = Math.hypot(ev.clientX - g.startClientX, ev.clientY - g.startClientY)
      if (!g.dragging && dist > 9) {
        g.dragging = true
        this.engine.grabThing(g.instanceId)
      }
      if (g.dragging) {
        g.lastWorldX = world.x
        g.lastWorldY = world.y
        this.engine.dragThing(world.x, world.y)
        this.renderer.setHoverSurface(this.findNearestSurfaceId(world.x, world.y))
        // Auto-pan slightly near screen edges on narrow phones while dragging
        const tf = this.renderer.getTransform()
        if (tf.isPannable) {
          const rect = this.canvas.getBoundingClientRect()
          const relX = ev.clientX - rect.left
          if (relX < 48) this.renderer.panCameraBy(10)
          else if (relX > rect.width - 48) this.renderer.panCameraBy(-10)
        }
      }
      return
    }

    if (g.kind === 'bit') {
      const dist = Math.hypot(ev.clientX - g.startClientX, ev.clientY - g.startClientY)
      if (!g.dragging && dist > 8) {
        g.dragging = true
        this.engine.grabCraftBit(g.bitKind)
      }
      if (g.dragging) {
        const now = performance.now()
        const dt = Math.max(0.016, (now - g.lastTime) / 1000)
        g.vx = (world.x - g.lastWorldX) / dt
        g.vy = (world.y - g.lastWorldY) / dt
        g.lastWorldX = world.x
        g.lastWorldY = world.y
        g.lastTime = now
        this.engine.dragCraftBit(world.x, world.y)
      }
      return
    }

    if (g.kind === 'curtain') {
      const spec = APOTHECARY_CURTAINS[g.side]
      const fullW = Math.abs(spec.closedInnerX - spec.anchorX)
      const ratio =
        g.side === 'left'
          ? 1 - (world.x - spec.anchorX) / fullW
          : 1 - (spec.anchorX - world.x) / fullW
      this.engine.setCurtainOpen(g.side, clamp(ratio / 0.74, 0, 1))
      return
    }

    if (g.kind === 'pan') {
      const dx = ev.clientX - g.lastClientX
      if (Math.abs(dx) > 2) g.moved = true
      g.lastClientX = ev.clientX
      this.renderer.panCameraBy(dx)
    }
  }

  private onPointerUp = (ev: PointerEvent): void => {
    this.activePointers.delete(ev.pointerId)
    const g = this.gesture
    if (!g || g.pointerId !== ev.pointerId) return
    this.gesture = null
    this.renderer.setHoverSurface(null)
    if (this.canvas.hasPointerCapture?.(ev.pointerId)) {
      this.canvas.releasePointerCapture(ev.pointerId)
    }

    if (g.kind === 'thing') {
      if (g.dragging) {
        this.engine.dropThing(g.lastWorldX, g.lastWorldY)
      } else {
        // Pure tap triggers functional affordance (lamp on/off, windmill spin, doll nod)
        this.engine.interactThing(g.instanceId)
      }
      this.emitUi()
      return
    }

    if (g.kind === 'bit') {
      if (g.dragging) {
        this.engine.dropCraftBit(g.lastWorldX, g.lastWorldY, g.vx, g.vy)
      } else {
        this.engine.passCraftBit(g.bitKind)
      }
      this.emitUi()
      return
    }

    if (g.kind === 'pan' && !g.moved) {
      this.selectedThingId = null
      this.renderer.setSelection(null, null)
      this.emitUi()
    }
  }

  private onPointerCancel = (ev: PointerEvent): void => {
    this.activePointers.delete(ev.pointerId)
    this.cancelGesture()
  }

  private cancelGesture(): void {
    this.gesture = null
    this.renderer.setHoverSurface(null)
    this.engine.cancelDrag()
  }

  // ---- Hit testing ----

  private hitTestThing(wx: number, wy: number): RoomThing | null {
    const snap = this.engine.getSnapshot()
    const bodies = this.engine.getBodies()
    let best: { thing: RoomThing; dist: number } | null = null
    for (const thing of snap.things) {
      const body = bodies.get(thing.instanceId)
      if (!body) continue
      const d = Math.hypot(wx - body.x, wy - body.y)
      if (d <= 44 && (!best || d < best.dist)) {
        best = { thing, dist: d }
      }
    }
    return best?.thing ?? null
  }

  private hitTestCurtainEdge(wx: number, wy: number): 'left' | 'right' | null {
    const snap = this.engine.getSnapshot()
    for (const side of ['left', 'right'] as const) {
      const b = getCurtainBounds(side, snap.curtains)
      const edgeX = side === 'left' ? b.xMax : b.xMin
      if (Math.abs(wx - edgeX) <= 30 && wy >= b.topY - 12 && wy <= b.bottomY + 12) {
        return side
      }
    }
    return null
  }

  private hitTestHangingHook(wx: number, wy: number): { surfaceId: RoomSurfaceId; u: number } | null {
    for (const spec of APOTHECARY_SURFACE_LIST) {
      if (spec.support !== 'hanging') continue
      if (wx >= spec.x1 - 24 && wx <= spec.x2 + 24 && Math.abs(wy - spec.y) <= 44) {
        return {
          surfaceId: spec.id,
          u: clamp((wx - spec.x1) / Math.max(1, spec.x2 - spec.x1), 0.08, 0.92),
        }
      }
    }
    return null
  }

  private findNearestSurfaceId(wx: number, wy: number): string | null {
    let best: { id: string; dist: number } | null = null
    for (const spec of APOTHECARY_SURFACE_LIST) {
      const clampedX = clamp(wx, spec.x1, spec.x2)
      const d = Math.hypot(wx - clampedX, wy - spec.y)
      if (d < 84 && (!best || d < best.dist)) {
        best = { id: spec.id, dist: d }
      }
    }
    return best?.id ?? null
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', this.onPointerDown)
    window.addEventListener('pointermove', this.onPointerMove)
    window.addEventListener('pointerup', this.onPointerUp)
    window.addEventListener('pointercancel', this.onPointerCancel)

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        const host = this.canvas.parentElement
        if (host) this.renderer.resize(host.clientWidth, host.clientHeight)
      })
      if (this.canvas.parentElement) this.resizeObserver.observe(this.canvas.parentElement)
    }
  }

  private unbindEvents(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('pointerup', this.onPointerUp)
    window.removeEventListener('pointercancel', this.onPointerCancel)
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
  }
}
