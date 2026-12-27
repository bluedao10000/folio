import {
  APOTHECARY_CURTAINS,
  APOTHECARY_SURFACE_LIST,
  APOTHECARY_SURFACES,
  ROOM_FLOOR_Y,
  ROOM_WORLD_HEIGHT,
  ROOM_WORLD_WIDTH,
  clamp,
  surfacePoint,
} from '../content/apothecary'
import { getCurtainBounds, resolveEndpointWorldPos } from '../core/physics'
import type { ApothecaryRoomEngine } from '../core/room-engine'
import type {
  CraftBitRuntime,
  DynamicBodyState,
  MaomaoState,
  ProjectedShadow,
  RoomThing,
  RoomThingKind,
} from '../types'

export type CompanionSpriteSheet = {
  image: HTMLImageElement
  frameWidth: number
  frameHeight: number
  columns: number
  frameCount: number
  baseFacing: 'left' | 'right'
  fallbackOnly?: boolean
}

export type ViewportTransform = {
  scale: number
  offsetX: number
  offsetY: number
  viewWidth: number
  viewHeight: number
  cameraX: number
  maxCameraX: number
  isPannable: boolean
}

export class RoomSoundSynth {
  private ctx: AudioContext | null = null
  private enabled = false

  setEnabled(value: boolean): void {
    this.enabled = value
    if (value) this.unlock()
  }

  isEnabled(): boolean {
    return this.enabled
  }

  unlock(): void {
    if (typeof window === 'undefined') return
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtor) return
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtor()
      } catch {
        this.ctx = null
      }
    }
    if (this.ctx?.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
  }

  play(kind: 'chime' | 'whoosh' | 'paper' | 'knot' | 'spark' | 'pop'): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return
    const now = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.connect(gain)
    gain.connect(this.ctx.destination)

    switch (kind) {
      case 'chime':
        osc.type = 'sine'
        osc.frequency.setValueAtTime(520, now)
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.16)
        gain.gain.setValueAtTime(0.055, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22)
        osc.start(now)
        osc.stop(now + 0.23)
        break
      case 'spark':
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(700, now)
        osc.frequency.exponentialRampToValueAtTime(1260, now + 0.22)
        gain.gain.setValueAtTime(0.045, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25)
        osc.start(now)
        osc.stop(now + 0.26)
        break
      case 'whoosh':
        osc.type = 'sine'
        osc.frequency.setValueAtTime(220, now)
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.1)
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.28)
        gain.gain.setValueAtTime(0.05, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.29)
        osc.start(now)
        osc.stop(now + 0.3)
        break
      case 'paper':
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(420, now)
        osc.frequency.exponentialRampToValueAtTime(260, now + 0.12)
        gain.gain.setValueAtTime(0.035, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14)
        osc.start(now)
        osc.stop(now + 0.15)
        break
      case 'knot':
        osc.type = 'sine'
        osc.frequency.setValueAtTime(360, now)
        osc.frequency.exponentialRampToValueAtTime(490, now + 0.08)
        gain.gain.setValueAtTime(0.04, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11)
        osc.start(now)
        osc.stop(now + 0.12)
        break
      case 'pop':
        osc.type = 'sine'
        osc.frequency.setValueAtTime(440, now)
        osc.frequency.exponentialRampToValueAtTime(290, now + 0.09)
        gain.gain.setValueAtTime(0.045, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1)
        osc.start(now)
        osc.stop(now + 0.11)
        break
    }
  }
}

export class ApothecaryCanvas {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private bgCanvas: HTMLCanvasElement
  private dpr = 1
  private cssWidth = 1200
  private cssHeight = 720
  private cameraX = 0
  private targetCameraX = 0
  private sprite: CompanionSpriteSheet | null = null
  private selectedThingId: string | null = null
  private linkingFromId: string | null = null
  private hoverSurfaceId: string | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas context unavailable')
    this.ctx = ctx
    this.bgCanvas = document.createElement('canvas')
    this.bgCanvas.width = ROOM_WORLD_WIDTH
    this.bgCanvas.height = ROOM_WORLD_HEIGHT
    this.paintStaticBackground()
  }

  setSpriteSheet(sheet: CompanionSpriteSheet | null): void {
    this.sprite = sheet
  }

  setSelection(thingId: string | null, linkingFromId: string | null = null): void {
    this.selectedThingId = thingId
    this.linkingFromId = linkingFromId
  }

  setHoverSurface(surfaceId: string | null): void {
    this.hoverSurfaceId = surfaceId
  }

  resize(width: number, height: number): void {
    this.cssWidth = Math.max(240, Math.floor(width))
    this.cssHeight = Math.max(200, Math.floor(height))
    this.dpr = clamp(window.devicePixelRatio || 1, 1, 2)
    this.canvas.width = Math.round(this.cssWidth * this.dpr)
    this.canvas.height = Math.round(this.cssHeight * this.dpr)
    this.canvas.style.width = `${this.cssWidth}px`
    this.canvas.style.height = `${this.cssHeight}px`
    this.clampCamera()
  }

  getTransform(): ViewportTransform {
    const aspect = this.cssWidth / Math.max(1, this.cssHeight)
    // On narrow portrait viewports, keep comfortable zoom so items & Maomao are touch-friendly, with horizontal pan!
    const isNarrow = aspect < 1.18
    const scale = isNarrow
      ? Math.max(this.cssHeight / ROOM_WORLD_HEIGHT, this.cssWidth / 760)
      : Math.min(this.cssWidth / ROOM_WORLD_WIDTH, this.cssHeight / ROOM_WORLD_HEIGHT)
    const scaledW = ROOM_WORLD_WIDTH * scale
    const scaledH = ROOM_WORLD_HEIGHT * scale
    const maxCameraX = Math.max(0, (scaledW - this.cssWidth) / scale)
    const clampedCam = clamp(this.cameraX, 0, maxCameraX)
    const offsetX = maxCameraX > 1 ? -clampedCam * scale : (this.cssWidth - scaledW) * 0.5
    const offsetY = (this.cssHeight - scaledH) * 0.5
    return {
      scale,
      offsetX,
      offsetY,
      viewWidth: this.cssWidth,
      viewHeight: this.cssHeight,
      cameraX: clampedCam,
      maxCameraX,
      isPannable: maxCameraX > 4,
    }
  }

  private clampCamera(): void {
    const tf = this.getTransform()
    this.cameraX = clamp(this.cameraX, 0, tf.maxCameraX)
    this.targetCameraX = clamp(this.targetCameraX, 0, tf.maxCameraX)
  }

  panCameraBy(deltaScreenX: number): void {
    const tf = this.getTransform()
    if (!tf.isPannable) return
    const next = clamp(this.cameraX - deltaScreenX / tf.scale, 0, tf.maxCameraX)
    this.cameraX = next
    this.targetCameraX = next
  }

  focusWorldX(worldX: number, immediate = false): void {
    const tf = this.getTransform()
    if (!tf.isPannable) return
    const visibleWorldW = this.cssWidth / tf.scale
    const desired = clamp(worldX - visibleWorldW * 0.5, 0, tf.maxCameraX)
    this.targetCameraX = desired
    if (immediate) this.cameraX = desired
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect()
    const sx = clientX - rect.left
    const sy = clientY - rect.top
    const tf = this.getTransform()
    return {
      x: (sx - tf.offsetX) / tf.scale,
      y: (sy - tf.offsetY) / tf.scale,
    }
  }

  render(engine: ApothecaryRoomEngine, dt: number): void {
    const tf = this.getTransform()
    if (tf.isPannable && Math.abs(this.targetCameraX - this.cameraX) > 0.5) {
      this.cameraX += (this.targetCameraX - this.cameraX) * clamp(dt * 7, 0, 1)
    }
    const nextTf = this.getTransform()
    const g = this.ctx
    g.save()
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)

    // Warm dark apothecary surround for letterboxed desktop aspect ratios
    g.fillStyle = '#122229'
    g.fillRect(0, 0, this.cssWidth, this.cssHeight)

    g.translate(nextTf.offsetX, nextTf.offsetY)
    g.scale(nextTf.scale, nextTf.scale)

    // 1. Cached static apothecary backdrop
    g.drawImage(this.bgCanvas, 0, 0)

    const snapshot = engine.getSnapshot()
    const bodies = engine.getBodies()
    const shadows = engine.getShadows()
    const maomao = engine.getMaomao()
    const simTime = engine.getSimTime()

    // 2. Surface-bound living traces (warm lamp rings, hook wear, herb dust)
    this.drawSurfaceTraces(g, snapshot.traces)

    // 3. Soft directional light cones from every lit lamp
    this.drawLampLightCones(g, snapshot.things, bodies, simTime)

    // 4. Interactive left/right cloth curtains + LIVE clipped ray-projected shadows
    this.drawCurtainWithShadows(g, 'left', snapshot.curtains, shadows, maomao, simTime)
    this.drawCurtainWithShadows(g, 'right', snapshot.curtains, shadows, maomao, simTime)

    // 5. Snap-hook & shelf highlights ONLY while dragging an item
    if (engine.getPlayerHeldId()) {
      this.drawPlacementGuides(g)
    }

    // 6. Red-thread links (catenary curve, taut pulse near max stretch)
    this.drawLinks(g, snapshot.links, snapshot.things, bodies, simTime)

    // 7. Ambient golden seed & bamboo tray
    this.drawSeedTray(g, engine.getSeedTray(), simTime)

    // 8. Bamboo craft mat & materials (when active)
    const craft = engine.getCraft()
    if (craft?.active) {
      this.drawCraftMat(g, craft, simTime, engine.getPlayerHeldBitKind())
    }

    // 9. Maomao (when behind hanging foreground props, or peeking from curtain)
    this.drawMaomao(g, maomao, simTime)

    // 10. All room objects (every unique instance with its crookedness, trim, butterfly wings, glow)
    const heldId = engine.getPlayerHeldId()
    const orderedThings = [...snapshot.things].sort((a, b) => {
      if (a.instanceId === heldId) return 1
      if (b.instanceId === heldId) return -1
      return (a.placement.support === 'hanging' ? 1 : 0) - (b.placement.support === 'hanging' ? 1 : 0)
    })
    for (const thing of orderedThings) {
      const body = bodies.get(thing.instanceId)
      if (!body) continue
      this.drawThing(g, thing, body, simTime, thing.instanceId === heldId, thing.instanceId === this.selectedThingId, thing.instanceId === this.linkingFromId)
    }

    // 11. Loose drifting papers, paper swallows, butterfly, sparks
    this.drawLoosePapers(g, engine.getLoosePapers())
    this.drawSwallows(g, engine.getSwallows())
    this.drawButterfly(g, engine.getButterfly())
    this.drawParticles(g, engine.getParticles())

    // 12. Maomao's speech bubble (always readable on top)
    if (maomao.speech) {
      this.drawSpeechBubble(g, maomao)
    }

    // 13. Subtle mobile pan hint rail when pannable
    if (nextTf.isPannable) {
      this.drawPanIndicator(g, nextTf)
    }

    g.restore()
  }

  // ---- Static painted apothecary background (cached once) ----

  private paintStaticBackground(): void {
    const g = this.bgCanvas.getContext('2d')
    if (!g) return
    const W = ROOM_WORLD_WIDTH
    const H = ROOM_WORLD_HEIGHT
    g.lineCap = 'round'

    // Subtle seeded deterministic helper for painting
    let s = 77
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)

    const gradY = (y: number, h: number, ...cs: string[]) => {
      const v = g.createLinearGradient(0, y, 0, y + h)
      cs.forEach((c, i) => v.addColorStop(i / (cs.length - 1), c))
      return v
    }

    // Warm herbal teal wall planks
    g.fillStyle = gradY(0, H, '#122630', '#2a4a49', '#1b3d40', '#15252e')
    g.fillRect(0, 0, W, H)
    for (let i = 0; i < W; i += 58) {
      g.fillStyle = 'rgba(7,22,35,0.22)'
      g.fillRect(i, 0, 3, H)
      g.strokeStyle = 'rgba(130,175,140,0.12)'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(i + 5, 0)
      g.lineTo(i + 5, H)
      g.stroke()
    }

    // Round apothecary moon-window with sunset sky, mountains, pagoda, maple leaves
    const r = 278
    const cx = W * 0.5
    const cy = H * 0.45
    g.save()
    g.translate(cx, cy)
    this.ellipse(g, 0, 0, r + 22, r + 22, '#38242a', '#10212a', 8)
    this.ellipse(g, 0, 0, r + 13, r + 13, '#bd7342', '#74402e', 5)
    this.ellipse(g, 0, 0, r + 7, r + 7, '#522d2a', '#ffd079', 2)
    g.beginPath()
    g.arc(0, 0, r, 0, Math.PI * 2)
    g.fillStyle = gradY(-r, 2 * r, '#396583', '#8fb8b6', '#ffce91', '#f38f62', '#743c49')
    g.fill()
    g.clip()

    // Sunset sun & soft clouds
    this.glow(g, r * 0.22, -r * 0.14, r * 0.82, 'rgba(255,235,172,0.82)')
    this.ellipse(g, r * 0.22, -r * 0.14, r * 0.22, r * 0.22, '#ffefb3')
    for (let i = 0; i < 26; i++) {
      this.ellipse(g, (rand() - 0.5) * 2 * r, (rand() - 0.6) * r, rand() * r * 0.34 + 10, 1.5 + rand() * 4.5, 'rgba(255,239,192,0.34)')
    }

    // Mountain ridges + tiny pagoda
    const ridgeColors = ['#ab8080', '#706279', '#455668', '#244557']
    for (let j = 0; j < 4; j++) {
      g.beginPath()
      g.moveTo(-r, r)
      for (let i = -r; i <= r; i += 4) {
        const h = i / r
        g.lineTo(i, r * (0.12 + j * 0.15 + 0.09 * Math.sin(h * 6 + j * 4) + 0.045 * Math.sin(h * 13 + j) - 0.12 * h * h))
      }
      g.lineTo(r, r)
      g.fillStyle = ridgeColors[j]
      g.fill()
      if (j === 1) {
        g.save()
        g.translate(-r * 0.34, r * 0.24)
        for (let k = 0; k < 3; k++) {
          g.save()
          g.translate(0, -k * 24)
          g.scale(1 - k * 0.15, 1 - k * 0.15)
          g.fillStyle = '#685364'
          g.fillRect(-20, -21, 40, 26)
          this.path(g, 'M-40 -16 Q-16 -16 0 -36 Q16 -16 40 -16 Q22 -8 0 -10 Q-22 -8 -40 -16', '#544558')
          for (let u = -1; u <= 1; u++) {
            g.fillStyle = '#ffbe70'
            g.fillRect(u * 11 - 2, -8, 4, 6)
          }
          g.restore()
        }
        g.restore()
      }
    }

    // Window lattice & autumn leaves
    for (const side of [-1, 1]) {
      g.save()
      g.scale(side, 1)
      for (const frac of [0.68, 0.76]) {
        this.line(g, r * frac, -r, r * frac, r, '#623c34', 6)
        this.line(g, r * frac - 3, -r, r * frac - 3, r, '#b06b40', 2)
      }
      for (let j = -3; j <= 3; j++) {
        this.line(g, r * 0.76, j * r * 0.22, r, j * r * 0.22, '#573833', 5)
      }
      for (let i = 0; i < 65; i++) {
        const lx = rand() * r * 0.9
        const ly = -r * 0.8 + lx * 0.18 + (rand() - 0.5) * r * 0.22
        this.leaf(g, lx, ly, rand() * Math.PI * 2, 0.35 + rand() * 0.65, ['#af4935', '#f7883c', '#c85930', '#ffb341'][i % 4])
      }
      g.restore()
    }
    g.restore()

    // Side apothecary herb drawer cabinets & glazed bottles
    for (const side of [0, 1]) {
      g.save()
      if (side === 1) {
        g.translate(W, 0)
        g.scale(-1, 1)
      }
      const w = 232
      this.cabinet(g, -10, H * 0.58, w + 10, H * 0.34)
      for (const yFrac of [0.27, 0.43, 0.58]) {
        const Y = yFrac * H
        this.roundBox(g, -4, Y, w + 8, 12, 2, '#42272a')
        this.roundBox(g, -4, Y - 3, w + 10, 5, 2, '#9c5633')
        for (let bx = 24; bx < w - 12; bx += 46) {
          this.bottle(g, bx, Y - 4, 0.5 + rand() * 0.58, ['#41746c', '#73505b', '#986038', '#446072'][Math.floor(rand() * 4)])
        }
      }
      g.restore()
    }

    // Subtle atmospheric shading
    g.fillStyle = gradY(0, H, 'rgba(9,26,41,0.58)', 'rgba(17,37,54,0.12)', 'rgba(8,23,35,0.28)')
    g.fillRect(0, 0, W, H)

    // Upper ceiling beams + warm hanging lanterns framing the sunset window cleanly
    for (let i = 0; i < 2; i++) {
      g.fillStyle = '#35262b'
      g.fillRect(0, i * 40, W, 28)
      this.line(g, 0, i * 40 + 23, W, i * 40 + 23, '#74402d', 4)
    }
    this.drawLantern(g, W * 0.725, 134, 0.64)
    this.drawLantern(g, W * 0.275, 140, 0.58)

    // Crossbeam rope & window hooks (subtle real physical mount points)
    const rope = APOTHECARY_SURFACES['beam-rope']
    g.strokeStyle = '#9a6842'
    g.lineWidth = 3.5
    g.beginPath()
    g.moveTo(rope.x1, rope.y - 6)
    g.quadraticCurveTo((rope.x1 + rope.x2) * 0.5, rope.y + 8, rope.x2, rope.y - 6)
    g.stroke()

    for (const id of ['hook-left', 'hook-right', 'curtain-left', 'curtain-right'] as const) {
      const sp = APOTHECARY_SURFACES[id]
      this.line(g, sp.x1 - 8, sp.y, sp.x2 + 8, sp.y, '#6f422d', 5)
      this.line(g, sp.x1 - 6, sp.y - 2, sp.x2 + 6, sp.y - 2, '#c8874e', 2)
      for (const u of [0.22, 0.5, 0.78]) {
        const hx = sp.x1 + (sp.x2 - sp.x1) * u
        this.ellipse(g, hx, sp.y + 4, 4, 4, '#d99f57', '#4e2a1f', 1.5)
      }
    }

    // Left & Right wooden shelves
    for (const id of ['shelf-left', 'shelf-right'] as const) {
      const sp = APOTHECARY_SURFACES[id]
      this.drawShelf(g, sp.x1, sp.y, sp.x2 - sp.x1)
    }

    // Main long apothecary wooden desk/floor
    const y = ROOM_FLOOR_Y
    g.fillStyle = gradY(y - 12, H - y + 12, '#e09654', '#945036', '#522d2b', '#38242a')
    g.fillRect(0, y - 12, W, H - y + 12)
    for (let i = 0; i < 95; i++) {
      const gx = rand() * W
      const gy = y + rand() * (H - y)
      this.line(g, gx, gy, gx + rand() * 90, gy, rand() < 0.5 ? 'rgba(59,30,33,0.18)' : 'rgba(255,214,123,0.22)', rand() * 2 + 0.5)
    }
    this.line(g, 0, y - 11, W, y - 11, '#f3b369', 4)
    this.line(g, 0, y + 22, W, y + 22, '#60302b', 4)
    this.line(g, 0, y + 26, W, y + 26, '#d38245', 2.5)
    this.cabinet(g, -16, y + 32, W + 32, H - y)
    g.fillStyle = gradY(y + 24, H - y, 'rgba(35,14,21,0.14)', 'rgba(41,22,33,0.78)')
    g.fillRect(0, y + 24, W, H - y)
  }

  // ---- Dynamic Foreground Layers ----

  private drawSurfaceTraces(g: CanvasRenderingContext2D, traces: ReturnType<ApothecaryRoomEngine['getSnapshot']>['traces']): void {
    for (const trace of traces) {
      if (trace.target.kind !== 'surface') continue
      const spec = APOTHECARY_SURFACES[trace.target.surfaceId]
      if (!spec) continue
      const x = spec.x1 + (spec.x2 - spec.x1) * trace.target.u
      const y = spec.y
      g.save()
      if (trace.kind === 'lamp-ring') {
        g.strokeStyle = `rgba(255, 214, 130, ${0.18 + trace.intensity * 0.24})`
        g.lineWidth = 2.4
        g.beginPath()
        g.ellipse(x, y - 2, 24, 5, 0, 0, Math.PI * 2)
        g.stroke()
      } else if (trace.kind === 'hook-wear') {
        g.fillStyle = `rgba(246, 198, 126, ${0.22 + trace.intensity * 0.25})`
        g.beginPath()
        g.arc(x, y + 4, 6, 0, Math.PI * 2)
        g.fill()
      } else {
        g.fillStyle = `rgba(235, 224, 188, ${0.14 + trace.intensity * 0.18})`
        g.beginPath()
        g.ellipse(x, y - 2, 18, 4, 0, 0, Math.PI * 2)
        g.fill()
      }
      g.restore()
    }
  }

  private drawLampLightCones(
    g: CanvasRenderingContext2D,
    things: readonly RoomThing[],
    bodies: ReadonlyMap<string, DynamicBodyState>,
    simTime: number,
  ): void {
    for (const thing of things) {
      if (thing.kind !== 'lamp' || !thing.lit) continue
      const body = bodies.get(thing.instanceId)
      if (!body) continue
      const pulse = 1 + Math.sin(simTime * 2.5 + body.glowPulse) * 0.04
      this.glow(g, body.x, body.y - 6, 175 * pulse, 'rgba(234, 255, 134, 0.22)')
      this.glow(g, body.x, body.y - 6, 86 * pulse, 'rgba(255, 240, 152, 0.34)')
    }
  }

  private drawCurtainWithShadows(
    g: CanvasRenderingContext2D,
    side: 'left' | 'right',
    curtains: ReturnType<ApothecaryRoomEngine['getSnapshot']>['curtains'],
    shadows: readonly ProjectedShadow[],
    maomao: Readonly<MaomaoState>,
    simTime: number,
  ): void {
    const bounds = getCurtainBounds(side, curtains)
    const width = Math.max(22, bounds.xMax - bounds.xMin)
    const height = bounds.bottomY - bounds.topY

    g.save()
    // Subtle cloth curtain body with woven warm linen tone so shadows read clearly!
    g.beginPath()
    g.roundRect(bounds.xMin, bounds.topY, width, height, 6)
    const clothGrad = g.createLinearGradient(bounds.xMin, bounds.topY, bounds.xMax, bounds.topY)
    if (side === 'left') {
      clothGrad.addColorStop(0, '#c89b6d')
      clothGrad.addColorStop(0.55, '#e7c697')
      clothGrad.addColorStop(1, '#d8b07e')
    } else {
      clothGrad.addColorStop(0, '#d8b07e')
      clothGrad.addColorStop(0.45, '#e7c697')
      clothGrad.addColorStop(1, '#c89b6d')
    }
    g.fillStyle = clothGrad
    g.fill()
    g.strokeStyle = '#6c3e2c'
    g.lineWidth = 2.5
    g.stroke()

    // Clip all pleats and projected shadows cleanly to the actual curtain cloth rectangle!
    g.clip()

    // Vertical soft cloth pleats
    const pleatCount = Math.max(3, Math.round(width / 34))
    for (let i = 1; i < pleatCount; i++) {
      const px = bounds.xMin + (width * i) / pleatCount
      g.strokeStyle = 'rgba(116, 68, 44, 0.16)'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(px, bounds.topY)
      g.lineTo(px + Math.sin(simTime * 1.4 + i) * 2.5, bounds.bottomY)
      g.stroke()
    }

    // Subtle backlit warm glow when any shadow is projected onto this curtain
    const sideShadows = shadows.filter(s => s.curtainSide === side)
    if (sideShadows.length > 0) {
      for (const sh of sideShadows) {
        this.glow(g, sh.x, sh.y, 82 * sh.scale, 'rgba(255, 241, 186, 0.32)')
      }
    }

    // Draw Maomao's own shadow behind the curtain when she hides & peeks!
    if (maomao.peekSide === side && maomao.peekAmount > 0.08) {
      const sx = side === 'left' ? bounds.xMax - 42 : bounds.xMin + 42
      const sy = bounds.bottomY - 56
      g.save()
      g.translate(sx, sy)
      g.fillStyle = `rgba(38, 22, 26, ${0.34 * maomao.peekAmount})`
      g.beginPath()
      g.ellipse(0, -18, 22, 24, 0, 0, Math.PI * 2)
      g.fill()
      g.beginPath()
      g.ellipse(-16, -34, 8, 12, -0.35, 0, Math.PI * 2)
      g.ellipse(16, -34, 8, 12, 0.35, 0, Math.PI * 2)
      g.fill()
      g.beginPath()
      g.roundRect(-24, 2, 48, 52, 12)
      g.fill()
      g.restore()
    }

    // Draw REAL ray-projected object silhouettes onto the curtain!
    for (const sh of sideShadows) {
      g.save()
      g.translate(sh.x, sh.y)
      g.rotate(sh.angle * 1.1)
      g.scale(sh.scale, sh.scale)
      g.fillStyle = `rgba(36, 20, 24, ${sh.opacity.toFixed(3)})`
      if (sh.casterKind === 'doll') {
        // Distinct grass-doll head + twin hair tufts + robe silhouette
        g.beginPath()
        g.arc(0, -16, 15, 0, Math.PI * 2)
        g.fill()
        g.beginPath()
        g.ellipse(-13, -24, 6, 9, -0.4, 0, Math.PI * 2)
        g.ellipse(13, -24, 6, 9, 0.4, 0, Math.PI * 2)
        g.fill()
        g.beginPath()
        g.moveTo(-14, -2)
        g.lineTo(14, -2)
        g.lineTo(20, 28)
        g.lineTo(-20, 28)
        g.closePath()
        g.fill()
      } else if (sh.casterKind === 'windmill') {
        for (let b = 0; b < 4; b++) {
          g.save()
          g.rotate((b * Math.PI) / 2 + sh.angle)
          g.beginPath()
          g.moveTo(0, 0)
          g.lineTo(22, -7)
          g.lineTo(14, 10)
          g.closePath()
          g.fill()
          g.restore()
        }
        g.fillRect(-3, 0, 6, 32)
      } else {
        g.beginPath()
        g.roundRect(-14, -22, 28, 42, 10)
        g.fill()
      }
      g.restore()
    }

    g.restore()

    // Tactile tassel handle on inner curtain edge so player knows curtains can be drawn open/closed
    const edgeX = side === 'left' ? bounds.xMax : bounds.xMin
    const handleY = (bounds.topY + bounds.bottomY) * 0.54
    this.line(g, edgeX, handleY - 14, edgeX, handleY + 14, '#8d362d', 4)
    this.ellipse(g, edgeX, handleY, 7, 7, '#f2b85b', '#6d2a25', 2)
  }

  private drawPlacementGuides(g: CanvasRenderingContext2D): void {
    g.save()
    for (const spec of APOTHECARY_SURFACE_LIST) {
      const hovered = this.hoverSurfaceId === spec.id
      if (spec.support === 'hanging') {
        for (const u of [0.22, 0.5, 0.78]) {
          const x = spec.x1 + (spec.x2 - spec.x1) * u
          g.strokeStyle = hovered ? 'rgba(182, 255, 224, 0.85)' : 'rgba(255, 232, 165, 0.45)'
          g.lineWidth = hovered ? 3 : 2
          g.beginPath()
          g.arc(x, spec.y + 8, hovered ? 11 : 8, 0, Math.PI * 2)
          g.stroke()
        }
      } else {
        g.strokeStyle = hovered ? 'rgba(182, 255, 224, 0.78)' : 'rgba(255, 232, 165, 0.28)'
        g.lineWidth = hovered ? 4 : 2.5
        g.setLineDash([8, 8])
        g.beginPath()
        g.moveTo(spec.x1 + 12, spec.y - 4)
        g.lineTo(spec.x2 - 12, spec.y - 4)
        g.stroke()
        g.setLineDash([])
      }
    }
    g.restore()
  }

  private drawLinks(
    g: CanvasRenderingContext2D,
    links: ReturnType<ApothecaryRoomEngine['getSnapshot']>['links'],
    things: readonly RoomThing[],
    bodies: ReadonlyMap<string, DynamicBodyState>,
    simTime: number,
  ): void {
    for (const link of links) {
      const p1 = resolveEndpointWorldPos(link.from, things, bodies)
      const p2 = resolveEndpointWorldPos(link.to, things, bodies)
      if (!p1 || !p2) continue
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y)
      const ratio = dist / Math.max(48, link.restLength)
      const sag = Math.max(0, (1 - ratio) * 44)
      const midX = (p1.x + p2.x) * 0.5
      const midY = (p1.y + p2.y) * 0.5 + sag + (ratio > 1.25 ? Math.sin(simTime * 42) * 3 : 0)

      g.save()
      g.strokeStyle = ratio > 1.35 ? '#ff5442' : '#d6453a'
      g.lineWidth = ratio > 1.35 ? 3.4 : 2.6
      g.beginPath()
      g.moveTo(p1.x, p1.y)
      g.quadraticCurveTo(midX, midY, p2.x, p2.y)
      g.stroke()
      this.ellipse(g, p1.x, p1.y, 4, 4, '#ff9a73', '#7a2521', 1.2)
      this.ellipse(g, p2.x, p2.y, 4, 4, '#ff9a73', '#7a2521', 1.2)
      g.restore()
    }
  }

  private drawThing(
    g: CanvasRenderingContext2D,
    thing: RoomThing,
    body: DynamicBodyState,
    simTime: number,
    isHeld: boolean,
    isSelected: boolean,
    isLinking: boolean,
  ): void {
    const pt = surfacePoint(thing.placement)

    // Hanging twine from hook/rod down to object
    if (thing.placement.support === 'hanging' && !isHeld) {
      g.save()
      g.strokeStyle = '#d79e5e'
      g.lineWidth = 2.4
      g.beginPath()
      g.moveTo(pt.anchorX, pt.anchorY)
      g.lineTo(body.x, body.y - 22)
      g.stroke()
      g.restore()
    }

    g.save()
    g.translate(body.x, body.y)
    g.rotate(body.angle)
    const scale = isHeld ? 1.12 : 1
    g.scale(scale, scale)

    // Soft contact shadow for standing objects
    if (thing.placement.support === 'standing' && !isHeld) {
      this.ellipse(g, 0, 32, 26, 6, 'rgba(30, 14, 16, 0.35)')
    }

    // Subtle selection / linking aura (no clunky UI chrome)
    if (isSelected || isLinking) {
      g.strokeStyle = isLinking ? '#ff7c66' : 'rgba(255, 232, 152, 0.85)'
      g.lineWidth = 2.6
      g.beginPath()
      g.arc(0, 0, 38, 0, Math.PI * 2)
      g.stroke()
    }

    if (thing.kind === 'lamp') {
      this.drawLampObject(g, thing, body, simTime)
    } else if (thing.kind === 'doll') {
      this.drawDollObject(g, thing, body, simTime)
    } else {
      this.drawWindmillObject(g, thing, body, simTime)
    }

    // Hanging trim charm inherited from second craft material
    if (thing.trim) {
      g.save()
      g.translate(18, 22)
      g.rotate(Math.sin(simTime * 3 + body.angle * 3) * 0.14)
      this.line(g, 0, -10, 0, 6, '#e2a35b', 1.6)
      if (thing.trim === 'lamp') {
        this.ellipse(g, 0, 10, 6, 6, '#efff7d', '#496e4b', 1.4)
      } else if (thing.trim === 'doll') {
        this.line(g, -4, 8, 4, 15, '#e84d3a', 2.4)
        this.line(g, 4, 8, -4, 15, '#e84d3a', 2.4)
      } else {
        this.ellipse(g, 0, 10, 6, 4, '#ffcb7d', '#8e4532', 1.3)
      }
      g.restore()
    }

    // Teal butterfly embroidery earned via butterfly lure!
    if (thing.wings) {
      this.drawWingsPin(g, -20, -18, 0.56)
    }

    // Subtle brass knot pin when locked ("就放这里")
    if (thing.locked) {
      this.ellipse(g, 20, -24, 7, 7, '#f0b857', '#5a2b20', 1.8)
      this.ellipse(g, 20, -24, 2.5, 2.5, '#5a2b20')
    }

    // Active firefly sparks for lamp-trimmed charms
    if (body.sparksUntil > simTime) {
      for (let i = 0; i < 5; i++) {
        const ph = simTime * 3.5 + i * 1.3
        const sx = Math.cos(ph) * 32
        const sy = Math.sin(ph * 1.2) * 26 - 8
        this.glow(g, sx, sy, 10, 'rgba(222, 255, 112, 0.72)')
        this.ellipse(g, sx, sy, 2.4, 2.4, '#ffffb8')
      }
    }

    g.restore()
  }

  private drawLampObject(g: CanvasRenderingContext2D, thing: RoomThing, body: DynamicBodyState, simTime: number): void {
    // Glass jar + brass cap + glowing firefly core
    this.roundBox(g, -16, -28, 32, 8, 3, '#a96c3f', '#42231b', 2)
    this.roundBox(g, -20, -20, 40, 48, 13, thing.lit ? 'rgba(232, 255, 156, 0.44)' : 'rgba(130, 168, 160, 0.28)', '#3c544b', 2.4)
    this.roundBox(g, -13, -13, 26, 34, 8, thing.lit ? 'rgba(252, 255, 186, 0.52)' : 'rgba(166, 198, 190, 0.16)')
    if (thing.lit) {
      const fx = Math.sin(simTime * 3.1 + body.glowPulse) * 6
      const fy = Math.cos(simTime * 2.4 + body.glowPulse) * 7
      this.glow(g, fx, fy + 2, 28, 'rgba(242, 255, 118, 0.85)')
      this.ellipse(g, fx, fy + 2, 5.5, 5.5, '#ffffd0')
      this.ellipse(g, -fx * 0.8, -fy * 0.6 + 6, 3.2, 3.2, '#e6ff8e')
    } else {
      this.ellipse(g, 0, 8, 4.5, 4.5, '#7f9982')
    }
    this.roundBox(g, -16, 24, 32, 7, 3, '#884e32', '#3f221b', 1.8)
  }

  private drawDollObject(g: CanvasRenderingContext2D, thing: RoomThing, body: DynamicBodyState, simTime: number): void {
    // Handwoven straw/grass doll with expressive head, twine waist, fluttering red ribbon!
    const flutter = Math.sin(simTime * 11) * (0.14 + body.ribbonFlutter * 0.45)

    // Straw body skirt
    g.beginPath()
    g.moveTo(-12, -4)
    g.lineTo(12, -4)
    g.lineTo(19, 30)
    g.lineTo(-19, 30)
    g.closePath()
    g.fillStyle = '#e5b864'
    g.fill()
    g.strokeStyle = '#623624'
    g.lineWidth = 2.2
    g.stroke()

    // Straw strands
    for (let i = -2; i <= 2; i++) {
      this.line(g, i * 4, 0, i * 6.5, 28, '#b67d37', 1.4)
    }

    // Red waist sash + fluttering ribbon tails (visibly flutter even when standing on desk!)
    this.roundBox(g, -14, -4, 28, 7, 3, '#d64538', '#682221', 1.5)
    g.save()
    g.translate(10, 0)
    g.rotate(flutter)
    g.strokeStyle = '#e85242'
    g.lineWidth = 3.2
    g.beginPath()
    g.moveTo(0, 0)
    g.quadraticCurveTo(14, 8, 22 + body.ribbonFlutter * 9, 18 - body.ribbonFlutter * 7)
    g.stroke()
    g.restore()

    // Woven round head + twin tufts + tiny ink dot eyes
    this.ellipse(g, 0, -18, 15, 14, '#f0cc7c', '#623624', 2.2)
    this.ellipse(g, -12, -26, 5.5, 8, '#e3b25a', '#623624', 1.8)
    this.ellipse(g, 12, -26, 5.5, 8, '#e3b25a', '#623624', 1.8)
    this.ellipse(g, -5, -18, 2.1, 2.3, '#3c211d')
    this.ellipse(g, 5, -18, 2.1, 2.3, '#3c211d')
    if (thing.crooked) {
      // Cute tilted smile for crooked handcrafted doll
      g.strokeStyle = '#7c342b'
      g.lineWidth = 1.6
      g.beginPath()
      g.arc(1, -13, 3.5, 0.2, Math.PI - 0.3)
      g.stroke()
    }
  }

  private drawWindmillObject(g: CanvasRenderingContext2D, _thing: RoomThing, body: DynamicBodyState, simTime: number): void {
    // Bamboo stem & base
    this.line(g, 0, -2, 0, 32, '#9e6238', 5)
    this.roundBox(g, -14, 26, 28, 7, 3, '#7b442b', '#3f221b', 1.8)

    // Wind streaks when actively blowing!
    if (body.windStrength > 0.16) {
      g.save()
      g.strokeStyle = `rgba(218, 250, 240, ${clamp(body.windStrength * 0.65, 0.12, 0.62)})`
      g.lineWidth = 2.2
      for (let i = 0; i < 3; i++) {
        const shift = ((simTime * 220 + i * 38) % 110) * body.windDir
        const wy = -18 + i * 14
        g.beginPath()
        g.moveTo(body.windDir * 24 + shift, wy)
        g.lineTo(body.windDir * 64 + shift, wy + Math.sin(simTime * 8 + i) * 4)
        g.stroke()
      }
      g.restore()
    }

    // Rotating 4-blade folded paper wheel
    g.save()
    g.translate(0, -8)
    g.rotate(body.spinAngle)
    const bladeColors = ['#ffca6b', '#ef7b68', '#ffe3a8', '#e56856']
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI / 2)
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(25, -9)
      g.lineTo(19, 12)
      g.closePath()
      g.fillStyle = bladeColors[i]
      g.fill()
      g.strokeStyle = '#6d3028'
      g.lineWidth = 1.8
      g.stroke()
    }
    this.ellipse(g, 0, 0, 6, 6, '#fff0b8', '#6d3028', 2)
    g.restore()
  }

  private drawCraftMat(
    g: CanvasRenderingContext2D,
    craft: NonNullable<ReturnType<ApothecaryRoomEngine['getCraft']>>,
    simTime: number,
    heldBitKind: RoomThingKind | null,
  ): void {
    g.save()
    g.translate(craft.matX, craft.matY)
    this.glow(g, 0, -24, 88, heldBitKind ? 'rgba(188, 255, 228, 0.55)' : 'rgba(255, 218, 108, 0.42)')
    this.ellipse(g, 0, 2, 72, 10, 'rgba(68, 32, 24, 0.44)')
    this.roundBox(g, -64, -15, 128, 19, 7, '#d9964e', '#452123', 2.4)
    for (let i = -54; i <= 54; i += 9) {
      this.line(g, i, -11, i, -2, '#96542b', 1.4)
    }
    for (const bx of [-44, 44]) {
      this.roundBox(g, bx - 3, -15, 6, 19, 1, '#ab3a32', '#ffb260', 1)
    }
    this.ellipse(g, 0, -14, 58, 9, '#946639', heldBitKind ? '#baffde' : '#ffe8a4', heldBitKind ? 3.5 : 2)

    if (craft.order.length === 0) {
      const bob = Math.sin(simTime * 5) * 3
      g.strokeStyle = '#fff0a4'
      g.lineWidth = 3.2
      g.beginPath()
      g.moveTo(-11, -56 + bob)
      g.lineTo(0, -46 + bob)
      g.lineTo(11, -56 + bob)
      g.stroke()
    } else {
      // Show in-progress craft on the mat
      g.save()
      g.translate(0, -40 + (craft.working ? Math.sin(simTime * 12) * 3 : 0))
      this.drawCraftBitGlyph(g, craft.order[0], 1.15)
      if (craft.order[1]) {
        g.translate(22, 12)
        this.drawCraftBitGlyph(g, craft.order[1], 0.72)
      }
      g.restore()
    }
    if (craft.wings) {
      this.drawWingsPin(g, -34, -26, 0.62)
    }
    g.restore()

    // Draw loose craft material bits on floor
    for (const bit of craft.bits) {
      if (bit.placed) continue
      const picked = heldBitKind === bit.kind
      g.save()
      this.ellipse(g, bit.x, ROOM_FLOOR_Y - 1, 20, 4.5, 'rgba(60, 28, 22, 0.35)')
      g.translate(bit.x, bit.y)
      if (picked) {
        this.glow(g, 0, 0, 42, 'rgba(255, 232, 152, 0.72)')
        g.scale(1.22, 1.22)
      }
      this.drawCraftBitGlyph(g, bit.kind, 1)
      g.restore()
    }
  }

  private drawCraftBitGlyph(g: CanvasRenderingContext2D, kind: RoomThingKind, scale: number): void {
    g.save()
    g.scale(scale, scale)
    if (kind === 'windmill') {
      g.rotate(-0.18)
      this.roundBox(g, -16, -15, 30, 30, 2, '#ffb876', '#672a30', 2)
      g.rotate(0.28)
      this.roundBox(g, -13, -15, 28, 30, 2, '#ffdec2', '#6f3031', 1.8)
      this.ellipse(g, -3, -4, 5, 5, '#ea6c54')
    } else if (kind === 'lamp') {
      this.glow(g, 0, 0, 30, 'rgba(242, 255, 112, 0.68)')
      this.ellipse(g, 0, 0, 15, 15, '#72b07a', '#35543e', 2.2)
      this.ellipse(g, 0, -1, 11, 11, '#ecff7c')
      this.ellipse(g, -4, -5, 3.5, 3, '#ffffff')
    } else {
      g.rotate(0.16)
      this.roundBox(g, -12, -14, 24, 28, 3, '#b83c36', '#6b252c', 2)
      for (let i = -2; i <= 2; i++) {
        this.line(g, -9, i * 4, 9, i * 4 - 2, '#ff8669', 1.8)
      }
      this.roundBox(g, -15, -16, 30, 5, 2, '#efb44e', '#512c23', 1.4)
      this.roundBox(g, -15, 11, 30, 5, 2, '#efb44e', '#512c23', 1.4)
    }
    g.restore()
  }

  private drawMaomao(g: CanvasRenderingContext2D, maomao: Readonly<MaomaoState>, simTime: number): void {
    const bob = maomao.phase === 'walk' || maomao.phase === 'carry' ? Math.abs(Math.sin(simTime * 11)) * 4 : Math.sin(simTime * 2.4) * 1.2
    const squashX = 1 + maomao.squash * 0.45
    const squashY = 1 - maomao.squash * 0.35

    g.save()
    g.translate(maomao.x, maomao.y)
    // Soft ground shadow
    this.ellipse(g, 0, 2, 30, 7, 'rgba(24, 14, 18, 0.36)')

    // Subtle reach telegraph indicator when Maomao is about to pick up or nudge an object!
    if (maomao.phase === 'reach' && maomao.reachingId) {
      g.save()
      g.strokeStyle = 'rgba(255, 232, 150, 0.75)'
      g.lineWidth = 2.4
      g.beginPath()
      g.arc(maomao.facing * 26, -54, 10 + maomao.reachProgress * 10, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }

    g.translate(0, -bob)
    g.scale(squashX, squashY)

    if (this.sprite && this.sprite.image.complete && this.sprite.image.naturalWidth > 0) {
      const sheet = this.sprite
      const mirror = (maomao.facing === 1 ? 'right' : 'left') !== sheet.baseFacing
      const drawH = 114
      const drawW = drawH * (sheet.frameWidth / sheet.frameHeight)

      g.save()
      if (mirror) g.scale(-1, 1)
      if (sheet.fallbackOnly || sheet.frameCount <= 1) {
        g.drawImage(sheet.image, -drawW * 0.5, -drawH + 6, drawW, drawH)
      } else {
        const frameIdx = this.pickSpriteFrame(maomao, simTime, sheet.frameCount)
        const col = frameIdx % sheet.columns
        const row = Math.floor(frameIdx / sheet.columns)
        const sx = col * sheet.frameWidth
        const sy = row * sheet.frameHeight
        g.drawImage(sheet.image, sx, sy, sheet.frameWidth, sheet.frameHeight, -drawW * 0.5, -drawH + 6, drawW, drawH)
      }
      g.restore()
    } else {
      // Clean warm silhouette fallback while atlas loads
      this.roundBox(g, -22, -74, 44, 68, 16, '#3f7662', '#1d362d', 2.4)
      this.ellipse(g, 0, -84, 19, 18, '#f5d9bf', '#5c382c', 2)
      this.ellipse(g, 0, -90, 21, 12, '#244d3e')
    }

    g.restore()
  }

  private pickSpriteFrame(maomao: Readonly<MaomaoState>, simTime: number, frameCount: number): number {
    // Official Folio Maomao 24-frame atlas:
    // idle: 0..3 (blink on 2), walk: 4..11, shy: 12..15, roll: 16..23
    if (frameCount < 16) return 0
    if (maomao.phase === 'walk' || maomao.phase === 'carry') {
      return 4 + (Math.floor(simTime * 10) % 8)
    }
    if (maomao.phase === 'surprised' || maomao.phase === 'peek') {
      return 12 + (Math.floor(simTime * 5) % 4)
    }
    if (maomao.phase === 'roll' && frameCount >= 24) {
      return 16 + (Math.floor(simTime * 9) % 8)
    }
    // Natural organic idle blink
    const cycle = simTime % 4.2
    if (cycle > 3.92 && cycle < 4.04) return 2
    return Math.floor(simTime * 1.2) % 2
  }

  private drawSpeechBubble(g: CanvasRenderingContext2D, maomao: Readonly<MaomaoState>): void {
    const text = maomao.speech
    if (!text) return
    g.save()
    g.font = '600 15px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif'
    const padX = 14
    const textW = Math.min(280, g.measureText(text).width)
    const boxW = textW + padX * 2
    const boxH = 34
    const bx = clamp(maomao.x - boxW * 0.5, 22, ROOM_WORLD_WIDTH - boxW - 22)
    const by = clamp(maomao.y - 148, 22, ROOM_WORLD_HEIGHT - 80)

    this.roundBox(g, bx, by, boxW, boxH, 16, 'rgba(255, 248, 232, 0.94)', '#7d4c32', 2)
    g.fillStyle = '#38221d'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, bx + boxW * 0.5, by + boxH * 0.5 + 0.5, boxW - 14)
    g.restore()
  }

  private drawSeedTray(g: CanvasRenderingContext2D, st: ReturnType<ApothecaryRoomEngine['getSeedTray']>, simTime: number): void {
    g.save()
    // Bamboo tray on desk
    g.translate(st.trayX, ROOM_FLOOR_Y)
    this.ellipse(g, 0, 1, 56, 7, 'rgba(34, 16, 18, 0.32)')
    this.roundBox(g, -48, -11, 96, 13, 6, st.soft ? '#e7bc74' : '#9c6342', '#4c2620', 2)
    if (st.soft) {
      this.roundBox(g, -42, -9, 84, 5, 3, '#fff0c2')
    }
    g.restore()

    // Golden seed or bloomed flower
    g.save()
    g.translate(st.seedX, st.seedY)
    if (st.bloomed) {
      this.glow(g, 0, -4, 24, 'rgba(255, 214, 138, 0.45)')
      this.line(g, 0, 12, 0, -2, '#629158', 2.6)
      for (let i = 0; i < 5; i++) {
        g.save()
        g.translate(0, -6)
        g.rotate((i * Math.PI * 2) / 5 + Math.sin(simTime * 1.8) * 0.05)
        this.ellipse(g, 0, -6, 4.5, 6.2, '#ffa18c')
        g.restore()
      }
      this.ellipse(g, 0, -6, 3.8, 3.8, '#ffe278')
    } else {
      this.glow(g, 0, 0, 18, 'rgba(255, 224, 114, 0.55)')
      this.ellipse(g, 0, 0, 9, 7, '#f7c54e', '#764523', 1.8)
    }
    g.restore()
  }

  private drawLoosePapers(g: CanvasRenderingContext2D, papers: ReturnType<ApothecaryRoomEngine['getLoosePapers']>): void {
    for (const p of papers) {
      g.save()
      g.translate(p.x, p.y)
      g.rotate(p.angle)
      this.roundBox(g, -13, -9, 26, 18, 2, '#fff0d2', '#824b35', 1.5)
      this.line(g, -7, -3, 7, -3, '#b88362', 1.2)
      this.line(g, -7, 2, 5, 2, '#b88362', 1.2)
      g.restore()
    }
  }

  private drawSwallows(g: CanvasRenderingContext2D, swallows: ReturnType<ApothecaryRoomEngine['getSwallows']>): void {
    for (const b of swallows) {
      g.save()
      g.translate(b.x, b.y)
      g.rotate(b.angle)
      g.beginPath()
      g.moveTo(16, 0)
      g.lineTo(-14, -9)
      g.lineTo(-8, 0)
      g.lineTo(-14, 9)
      g.closePath()
      g.fillStyle = '#fff1cf'
      g.fill()
      g.strokeStyle = '#8b4d37'
      g.lineWidth = 1.6
      g.stroke()
      g.restore()
    }
  }

  private drawButterfly(g: CanvasRenderingContext2D, bf: ReturnType<ApothecaryRoomEngine['getButterfly']>): void {
    const flap = Math.abs(Math.sin(bf.wingPhase)) * 0.72 + 0.28
    g.save()
    g.translate(bf.x, bf.y)
    g.rotate(clamp(bf.vx * 0.002, -0.35, 0.35))
    this.glow(g, 0, 0, 22, 'rgba(116, 245, 232, 0.34)')
    for (const side of [-1, 1]) {
      g.save()
      g.scale(side * flap, 1)
      this.path(g, 'M0 0 Q-9 -20 -21 -12 Q-21 0 -9 2 Q-21 7 -10 13 Q-3 15 0 1', '#62e8da', '#194a59', 2)
      this.ellipse(g, -13, -7, 3, 3, '#dcfff2')
      g.restore()
    }
    this.ellipse(g, 0, 0, 2.2, 8, '#f6d282', '#5f3420', 1.4)
    g.restore()
  }

  private drawParticles(g: CanvasRenderingContext2D, particles: ReturnType<ApothecaryRoomEngine['getParticles']>): void {
    for (const p of particles) {
      const alpha = clamp(p.life / Math.max(0.01, p.maxLife), 0, 1)
      g.save()
      g.globalAlpha = alpha
      this.ellipse(g, p.x, p.y, p.radius, p.radius, p.color)
      g.restore()
    }
  }

  private drawPanIndicator(g: CanvasRenderingContext2D, tf: ViewportTransform): void {
    const barW = 140
    const visibleW = tf.viewWidth / tf.scale
    const x0 = tf.cameraX + (visibleW - barW) * 0.5
    const y0 = ROOM_WORLD_HEIGHT - 16
    const thumbW = clamp((visibleW / ROOM_WORLD_WIDTH) * barW, 28, barW)
    const ratio = tf.maxCameraX > 0 ? tf.cameraX / tf.maxCameraX : 0
    this.roundBox(g, x0, y0, barW, 5, 3, 'rgba(255, 232, 184, 0.18)')
    this.roundBox(g, x0 + ratio * (barW - thumbW), y0, thumbW, 5, 3, 'rgba(255, 224, 150, 0.62)')
  }

  // ---- Drawing primitives ----

  private roundBox(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill?: string | CanvasGradient, stroke?: string, lw = 1.5): void {
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = lw
      g.stroke()
    }
  }

  private ellipse(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill?: string | CanvasGradient, stroke?: string, lw = 1.5): void {
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = lw
      g.stroke()
    }
  }

  private line(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, stroke: string, lw = 2): void {
    g.beginPath()
    g.moveTo(x1, y1)
    g.lineTo(x2, y2)
    g.strokeStyle = stroke
    g.lineWidth = lw
    g.stroke()
  }

  private path(g: CanvasRenderingContext2D, d: string, fill?: string, stroke?: string, lw = 1.5): void {
    const q = new Path2D(d)
    if (fill) {
      g.fillStyle = fill
      g.fill(q)
    }
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = lw
      g.stroke(q)
    }
  }

  private glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, rgba: string): void {
    const v = g.createRadialGradient(x, y, 0, x, y, r)
    v.addColorStop(0, rgba)
    v.addColorStop(1, 'rgba(255, 240, 170, 0)')
    g.fillStyle = v
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }

  private leaf(g: CanvasRenderingContext2D, x: number, y: number, a: number, s: number, c: string): void {
    g.save()
    g.translate(x, y)
    g.rotate(a)
    g.scale(s, s)
    this.path(g, 'M0 0 Q-11 -10 0 -25 Q11 -10 0 0', c)
    g.restore()
  }

  private bottle(g: CanvasRenderingContext2D, x: number, y: number, s: number, c: string): void {
    g.save()
    g.translate(x, y)
    g.scale(s, s)
    this.path(g, 'M-9 -48 L9 -48 L9 -36 Q10 -32 16 -28 Q21 -22 18 -4 Q17 0 12 0 L-12 0 Q-18 0 -18 -7 L-18 -20 Q-19 -27 -11 -32 Q-7 -35 -9 -48', c, '#18292c', 2)
    this.roundBox(g, -9, -54, 18, 8, 2, '#a46745')
    this.roundBox(g, -11, -24, 22, 14, 3, '#eac486')
    g.restore()
  }

  private cabinet(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    this.roundBox(g, x, y, w, h, 3, '#2b272b')
    const cols = Math.max(1, Math.ceil(w / 82))
    const cw = w / cols
    for (let j = 0; j < h / 50; j++) {
      for (let i = 0; i < cols; i++) {
        const ax = x + i * cw + 2
        const ay = y + j * 50 + 2
        this.roundBox(g, ax, ay, cw - 4, 46, 4, '#6a3b30', '#291f23', 1.8)
        this.roundBox(g, ax + 5, ay + 6, cw - 14, 34, 3, '#57342c', '#8c4c34', 1)
        this.roundBox(g, ax + cw * 0.5 - 11, ay + 8, 18, 8, 1, '#c8925b')
        this.ellipse(g, ax + cw * 0.5 - 2, ay + 27, 5, 4.5, '#302224', '#c08a50', 1.4)
      }
    }
  }

  private drawShelf(g: CanvasRenderingContext2D, x: number, y: number, w: number): void {
    g.save()
    g.translate(x, y)
    this.roundBox(g, 5, 7, w - 10, 24, 6, '#482832', '#291f26', 2.5)
    this.roundBox(g, 9, 10, w - 18, 13, 4, '#995036')
    for (const bx of [16, w - 16]) {
      this.roundBox(g, bx - 7, 8, 14, 21, 2, '#ba753c')
      this.ellipse(g, bx, 17, 3, 3, '#ffda84')
    }
    const plank = g.createLinearGradient(0, -2, 0, 12)
    plank.addColorStop(0, '#ffda81')
    plank.addColorStop(0.5, '#cc7642')
    plank.addColorStop(1, '#88402c')
    this.roundBox(g, 0, -2, w, 14, 4, plank, '#482832', 2)
    this.line(g, 4, 0, w - 4, 0, '#ffe297', 2.5)
    g.restore()
  }

  private drawLantern(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    g.save()
    g.translate(x, y)
    g.scale(s, s)
    this.line(g, 0, -260, 0, -45, '#4a3029', 4)
    this.glow(g, 0, 0, 126, 'rgba(255, 145, 63, 0.52)')
    const body = g.createLinearGradient(0, -42, 0, 42)
    body.addColorStop(0, '#e34e28')
    body.addColorStop(0.4, '#ffbf57')
    body.addColorStop(0.75, '#ffd876')
    body.addColorStop(1, '#f87535')
    this.roundBox(g, -30, -42, 60, 84, 22, body, '#682d2a', 2.6)
    for (let i = -3; i <= 3; i++) {
      this.line(g, -28, i * 10, 28, i * 10, 'rgba(185, 62, 40, 0.32)', 1.4)
    }
    this.roundBox(g, -20, -45, 40, 8, 3, '#582733')
    this.roundBox(g, -20, 38, 40, 8, 3, '#582733')
    this.line(g, 0, 46, 0, 78, '#eb7543', 3.5)
    this.ellipse(g, 0, 56, 5.5, 5.5, '#f6c961')
    this.roundBox(g, -4.5, 62, 9, 24, 4, '#cd4e35')
    g.restore()
  }

  private drawWingsPin(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    g.save()
    g.translate(x, y)
    g.rotate(-0.24)
    g.scale(s, s)
    for (const side of [-1, 1]) {
      g.save()
      g.scale(side, 1)
      this.path(g, 'M0 0 Q-9 -24 -24 -15 Q-24 0 -10 2 Q-25 7 -13 15 Q-4 17 0 1', '#5ee6d9', '#184556', 2.5)
      g.restore()
    }
    this.ellipse(g, 0, 0, 3, 9, '#f9d383', '#663721', 1.8)
    g.restore()
  }
}

export function loadSpriteSheet(src: string, fallbackOnly = false): Promise<CompanionSpriteSheet> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (fallbackOnly || img.naturalWidth <= 256) {
        resolve({
          image: img,
          frameWidth: img.naturalWidth,
          frameHeight: img.naturalHeight,
          columns: 1,
          frameCount: 1,
          baseFacing: 'right',
          fallbackOnly: true,
        })
        return
      }
      const frameWidth = 256
      const frameHeight = 256
      const columns = Math.max(1, Math.floor(img.naturalWidth / frameWidth))
      const rows = Math.max(1, Math.floor(img.naturalHeight / frameHeight))
      resolve({
        image: img,
        frameWidth,
        frameHeight,
        columns,
        frameCount: columns * rows,
        baseFacing: 'right',
      })
    }
    img.onerror = () => reject(new Error('Failed to load sprite sheet'))
    img.src = src
  })
}
