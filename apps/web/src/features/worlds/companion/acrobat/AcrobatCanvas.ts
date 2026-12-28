import type { CompanionSpriteSheet } from '../types'
import type { ChatAcrobatEngine } from './acrobat-engine'
import type { AcrobatPropAtlas, AcrobatPropId } from './prop-atlas'
import { MAOMAO_APOTHECARY_THEME, type AcrobatThemePalette } from './themes'

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

export class AcrobatCanvasRenderer {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private dpr = 1
  private sprite: CompanionSpriteSheet | null = null
  private props: AcrobatPropAtlas | null = null
  private palette: AcrobatThemePalette = MAOMAO_APOTHECARY_THEME.palette
  private themeId = MAOMAO_APOTHECARY_THEME.id
  private ambientOpacity = 1

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D context unavailable')
    this.ctx = ctx
  }

  setSpriteSheet(sheet: CompanionSpriteSheet | null): void {
    this.sprite = sheet
  }

  setPropAtlas(atlas: AcrobatPropAtlas | null): void {
    this.props = atlas
  }

  setPalette(palette: AcrobatThemePalette, themeId?: string): void {
    this.palette = palette
    if (themeId) this.themeId = themeId
  }

  /** Smoothly softens side shelves, curtains, and edge toys during multi-turn reading/scrolling. */
  setAmbientOpacity(target: number): void {
    const clamped = clamp(target, 0.35, 1)
    this.ambientOpacity += (clamped - this.ambientOpacity) * 0.16
    if (Math.abs(clamped - this.ambientOpacity) < 0.01) this.ambientOpacity = clamped
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width))
    const h = Math.max(1, Math.floor(height))
    this.dpr = clamp(window.devicePixelRatio || 1, 1, h < 420 ? 3 : 2)
    this.canvas.width = Math.round(w * this.dpr)
    this.canvas.height = Math.round(h * this.dpr)
    this.canvas.style.width = `${w}px`
    this.canvas.style.height = `${h}px`
  }

  render(engine: ChatAcrobatEngine): void {
    const g = this.ctx
    g.save()
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    g.clearRect(0, 0, engine.W, engine.H)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.imageSmoothingEnabled = true
    g.imageSmoothingQuality = 'high'

    // 1. Antique carved rosewood apothecary shelves (softened automatically during dense multi-turn reading)
    g.save()
    g.globalAlpha = this.ambientOpacity
    for (const l of engine.ledges) {
      if (!l.visibleShelf) continue
      this.drawShelf(g, l.a, l.y, l.b - l.a, l.kind === 'top-perch')
    }

    // Only the room places the windmill and lamp right in front of the silk.
    if (engine.showToys && !engine.room) this.drawToys(g, engine)
    const cover = engine.hiding()
    for (const k of [1, 2]) {
      if (cover?.k !== k) this.drawCurtain(g, engine, k)
    }
    if (engine.showToys && engine.room) this.drawToys(g, engine)
    g.restore()

    // 4. Maomao with full parabolic jump/coil/skid/settle/roll squash-stretch + ledge drop shadow!
    this.drawMaomao(g, engine)

    // Hiding curtain drawn over Maomao so she genuinely peeks out from behind the silk!
    if (cover && (cover.k === 1 || cover.k === 2)) {
      g.save()
      g.globalAlpha = Math.max(0.75, this.ambientOpacity)
      this.drawCurtain(g, engine, cover.k)
      g.restore()
    }

    // 5. Draggable hand-woven bamboo tray (soft sage cushion / hard plum drum) & spirit seed / peony flower
    this.drawTray(g, engine)
    this.drawSeedOrFlower(g, engine)

    // 6. Ink-outlined petals, jade swallowtail butterfly, parchment origami swallow & warm gold dust motes
    this.drawPetals(g, engine)
    this.drawButterfly(g, engine)
    if (engine.showToys && engine.toys.swallow) {
      this.drawSwallow(g, engine)
    }
    this.drawParticles(g, engine)

    // 7. Subtle warm-gold ripple ring when player taps a ledge or butterfly
    if (engine.T - engine.actor.callAt < 0.5) {
      const f = (engine.T - engine.actor.callAt) * 2
      const l = engine.ledges[engine.actor.tk] ?? engine.ledges[0]
      g.save()
      g.globalAlpha = (1 - f) * 0.85
      g.strokeStyle = this.palette.rippleStroke
      g.lineWidth = 2.2
      g.beginPath()
      g.ellipse(engine.actor.tx, l.y - 3, 10 + 22 * f, 4 + 9 * f, 0, 0, Math.PI * 2)
      g.stroke()
      g.restore()
    }

    // 8. Refined warm-parchment apothecary speech tag right above Maomao
    if (!cover && engine.T < engine.actor.until && engine.actor.text && !engine.calm) {
      this.drawSpeechBubble(g, engine)
    }

    g.restore()
  }

  private drawProp(
    g: CanvasRenderingContext2D,
    id: AcrobatPropId,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): boolean {
    const atlas = this.props
    if (!atlas || !atlas.ready) return false
    const frame = atlas.frames[id]
    if (!frame) return false
    g.drawImage(atlas.image, frame.x, frame.y, frame.w, frame.h, dx, dy, dw, dh)
    return true
  }

  private drawShelf(g: CanvasRenderingContext2D, x: number, y: number, w: number, slim: boolean): void {
    g.save()
    g.translate(x, y)
    const drawW = w + 10
    const drawH = clamp(drawW * (98 / 420), slim ? 22 : 28, slim ? 34 : 50)
    // Soft ambient shadow beneath shelf plank
    g.save()
    g.globalAlpha = slim ? 0.28 : 0.36
    this.roundBox(g, 8, 5, w - 16, 10, 5, 'rgba(12, 8, 14, 0.72)')
    g.restore()

    if (this.drawProp(g, 'shelf', -5, -3, drawW, drawH)) {
      g.restore()
      return
    }

    // Clean fallback while sprite finishes async decode
    const grad = g.createLinearGradient(0, -2, 0, 10)
    grad.addColorStop(0, '#c68a58')
    grad.addColorStop(0.55, '#864e32')
    grad.addColorStop(1, '#582f22')
    this.roundBox(g, 0, -2, w, slim ? 8 : 10, 4, grad, '#2d2224', 1.6)
    g.restore()
  }

  private drawCurtain(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine, k: number): void {
    const l = engine.ledges[k]
    if (!l) return
    const side = k === 1 ? 1 : -1
    const tug = engine.getCurtainTug(k)
    const ch = engine.room ? Math.min(94, l.y - 48) : engine.small ? 104 : 152
    const cw = ch * (170 / 290)

    g.save()
    g.translate(k === 1 ? l.a - 4 : l.b + 4, l.y - 2)
    g.scale(side, 1)

    // Subtle sway when Maomao brushes or hides behind the silk curtain
    g.translate(tug * 0.45, 0)

    const drawn = this.drawProp(g, 'curtain', -4, -ch, cw, ch)
    if (!drawn) {
      const clothGrad = g.createLinearGradient(0, -ch, 0, 0)
      clothGrad.addColorStop(0, '#224c4b')
      clothGrad.addColorStop(0.55, '#2f6561')
      clothGrad.addColorStop(1, '#1d4042')
      this.roundBox(g, 0, -ch + 6, cw * 0.85, ch - 8, 6, clothGrad, '#22282a', 1.6)
    }

    // Real-time backlit silhouette of the hanging herb doll projected onto the left pine-teal silk curtain!
    if (k === 1 && engine.hasCurtainShadow()) {
      g.save()
      g.beginPath()
      g.roundRect(cw * 0.1, -ch * 0.88, cw * 0.72, ch * 0.76, 8)
      g.clip()
      this.glow(g, cw * 0.46, -ch * 0.5, cw * 0.62, 'rgba(255, 226, 152, 0.24)')
      g.translate(cw * 0.45 + Math.sin(engine.toys.dollAngle) * 12, -ch * 0.52)
      g.rotate(engine.toys.dollAngle * 1.1)
      g.fillStyle = 'rgba(14, 24, 28, 0.44)'
      if (this.themeId === 'imperial-jinshi') {
        // Ornate circular jade medallion + silk knot & flowing tassel shadow on Jinshi's indigo curtain!
        g.beginPath()
        g.arc(0, -10, 11, 0, Math.PI * 2)
        g.fill()
        g.globalCompositeOperation = 'destination-out'
        g.beginPath()
        g.arc(0, -10, 3.5, 0, Math.PI * 2)
        g.fill()
        g.globalCompositeOperation = 'source-over'
        g.beginPath()
        g.ellipse(0, 5, 6.5, 4, 0, 0, Math.PI * 2)
        g.fill()
        g.beginPath()
        g.moveTo(-3.5, 9)
        g.lineTo(3.5, 9)
        g.lineTo(6, 26)
        g.lineTo(-6, 26)
        g.closePath()
        g.fill()
      } else {
        // Head & tiny ears shadow
        g.beginPath()
        g.arc(0, -13, 10.5, 0, Math.PI * 2)
        g.fill()
        g.beginPath()
        g.ellipse(-6, -23, 3.8, 5.5, -0.45, 0, Math.PI * 2)
        g.ellipse(6, -23, 3.8, 5.5, 0.45, 0, Math.PI * 2)
        g.fill()
        // Flared herb doll skirt shadow
        g.beginPath()
        g.moveTo(-8, -3)
        g.lineTo(8, -3)
        g.lineTo(14, 20)
        g.lineTo(-14, 20)
        g.closePath()
        g.fill()
      }
      g.restore()
    }

    g.restore()
  }

  private drawToys(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine): void {
    const t = engine.toys
    const T = engine.T
    const l1 = engine.ledges[1]
    const l2 = engine.ledges[2]

    // 1. Antique Octagonal Firefly Apothecary Lantern on left shelf
    if (l1) {
      const lampH = engine.room ? 38 : engine.small ? 54 : 66
      const lampW = lampH * (96 / 184)
      const baseY = l1.y + 1
      g.save()
      g.translate(t.lampX, baseY)
      // Contact shadow on wooden shelf
      this.ellipse(g, 0, 0, lampW * 0.46, 3.2, 'rgba(18, 10, 14, 0.42)')
      if (t.lampLit) {
        this.glow(g, 0, -lampH * 0.48, engine.small ? 48 : 66, 'rgba(255, 224, 134, 0.24)')
      }
      const drewLamp = this.drawProp(
        g,
        t.lampLit ? 'lamp-lit' : 'lamp-off',
        -lampW / 2,
        -lampH,
        lampW,
        lampH,
      )
      if (!drewLamp) {
        this.roundBox(g, -11, -34, 22, 34, 6, t.lampLit ? '#f4d98c' : '#8da3a0', '#2d2224', 1.6)
      }
      // Gentle living firefly shimmer specks floating inside the lit glass
      if (t.lampLit && !engine.calm) {
        const fx1 = Math.sin(T * 2.6) * (lampW * 0.16)
        const fy1 = -lampH * 0.46 + Math.cos(T * 2.1) * (lampH * 0.08)
        const fx2 = Math.cos(T * 3.1 + 1.4) * (lampW * 0.14)
        const fy2 = -lampH * 0.56 + Math.sin(T * 2.4 + 0.8) * (lampH * 0.07)
        this.glow(g, fx1, fy1, 12, 'rgba(255, 245, 168, 0.62)')
        this.ellipse(g, fx1, fy1, 2.2, 2.2, '#fffbe0')
        this.ellipse(g, fx2, fy2, 1.6, 1.6, '#ffefb0')
      }
      g.restore()
    }

    // 2. Hanging Handmade Linen-and-Straw Herb Charm Doll tied right to the curtain rod height
    const ch = engine.room ? Math.min(94, l1.y - 48) : engine.small ? 104 : 152
    const anchorY = l1 ? l1.y - ch + 8 : t.dollY - 46
    const ropeLen = engine.room ? 12 : engine.small ? 32 : 48
    const bx = t.dollX + Math.sin(t.dollAngle) * ropeLen
    const by = anchorY + Math.cos(t.dollAngle) * ropeLen
    const dollH = engine.room ? 32 : engine.small ? 54 : 66
    const dollW = dollH * (109 / 186)

    g.save()
    // Small brass hanging peg/knot at top anchor so the hemp cord never floats in mid-air
    this.ellipse(g, t.dollX, anchorY, 3, 3, '#d7aa60', '#3a2722', 1.2)
    // Fine braided hemp cord from anchor down to doll loop
    g.strokeStyle = '#3a2722'
    g.lineWidth = 2.6
    g.beginPath()
    g.moveTo(t.dollX, anchorY)
    g.lineTo(bx, by + 3)
    g.stroke()
    g.strokeStyle = '#b99364'
    g.lineWidth = 1.3
    g.beginPath()
    g.moveTo(t.dollX, anchorY)
    g.lineTo(bx, by + 3)
    g.stroke()

    g.translate(bx, by)
    g.rotate(t.dollAngle)
    if (!this.drawProp(g, 'doll', -dollW / 2, -3, dollW, dollH)) {
      this.ellipse(g, 0, 18, 12, 12, '#efe2cc', '#382528', 1.6)
      this.roundBox(g, -12, 28, 24, 22, 5, '#d7b884', '#382528', 1.6)
    }
    // Subtle breeze shimmer when windmill blows the doll
    if (t.dollRibbonFlutter > 0.15 && !engine.calm) {
      g.save()
      g.globalAlpha = Math.min(0.75, t.dollRibbonFlutter)
      g.strokeStyle = '#993943'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(4, dollH * 0.56)
      g.quadraticCurveTo(14, dollH * 0.62 + Math.sin(T * 13) * 4, 20, dollH * 0.72)
      g.stroke()
      g.restore()
    }
    g.restore()

    // 3. Traditional Bamboo-and-Folded-Paper Windmill on right shelf
    if (l2) {
      const standH = engine.small ? 52 : 64
      const standW = standH * (54 / 196)
      const bladeSize = engine.small ? 48 : 58
      const baseY = l2.y + 1
      const pinOffsetY = -standH * 0.87

      g.save()
      g.translate(t.millX, baseY)
      this.ellipse(g, 0, 0, standW * 0.65, 3, 'rgba(18, 10, 14, 0.42)')

      // Windmill breeze ribbons when spinning fast
      if (T < t.millWindUntil && Math.abs(t.millSpeed) > 0.8) {
        g.save()
        g.strokeStyle = 'rgba(226, 244, 236, 0.52)'
        g.lineWidth = 1.8
        for (let i = 0; i < 3; i++) {
          const shift = ((T * 195 + i * 34) % 92) * t.millWindDir
          const wy = pinOffsetY - 12 + i * 11
          g.beginPath()
          g.moveTo(t.millWindDir * 18 + shift, wy)
          g.quadraticCurveTo(
            t.millWindDir * 35 + shift,
            wy - 3 + Math.sin(T * 8 + i) * 2.5,
            t.millWindDir * 52 + shift,
            wy,
          )
          g.stroke()
        }
        g.restore()
      }

      if (!this.drawProp(g, 'windmill-stand', -standW / 2, -standH, standW, standH)) {
        g.strokeStyle = '#8b623c'
        g.lineWidth = 3.5
        g.beginPath()
        g.moveTo(0, pinOffsetY)
        g.lineTo(0, 0)
        g.stroke()
      }

      // Rotating 4-blade folded paper pinwheel centered right on the stand's brass rivet!
      g.translate(0, pinOffsetY)
      g.rotate(t.millAngle)
      if (!this.drawProp(g, 'windmill-blades', -bladeSize / 2, -bladeSize / 2, bladeSize, bladeSize)) {
        const blades = ['#a94856', '#f2e5c9', '#6c9c70', '#dfb163']
        for (let i = 0; i < 4; i++) {
          g.rotate(Math.PI / 2)
          g.beginPath()
          g.moveTo(0, 0)
          g.lineTo(18, -6)
          g.lineTo(14, 10)
          g.closePath()
          g.fillStyle = blades[i]
          g.fill()
          g.strokeStyle = '#382528'
          g.lineWidth = 1.4
          g.stroke()
        }
      }
      g.restore()
    }
  }

  private drawMaomao(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine): void {
    const a = engine.actor
    const T = engine.T
    const cover = engine.hiding()
    const air = a.jump
    // The room reserves 48px for the speech tail and controls, even on a short screen.
    const side = engine.room
      ? Math.min(123 * engine.scaleM, Math.max(1, (a.y - 48) / 0.91))
      : (engine.small ? 106 : 122) * engine.scaleM
    const foot = side * (246 / 256)

    // Pick frame from Folio's official 24-frame Maomao atlas (`0..3 idle`, `4..11 walk`, `12..15 shy`, `16..23 roll`)
    let frame = 0
    const ageReact = T - a.react
    if (air) {
      const u = air.age / Math.max(0.01, air.t)
      frame = u < 0.12 ? 16 : u < 0.45 ? 6 : u < 0.78 ? 10 : 16
    } else if (a.coil) {
      frame = 16
    } else if (a.settle > 0 && T - a.land < 0.1) {
      frame = 16
    } else if (!engine.calm && a.tumble !== null && T - a.tumble < engine.rollDuration) {
      const t = (T - a.tumble) * (0.96 / engine.rollDuration)
      const stops = [0.11, 0.22, 0.335, 0.455, 0.575, 0.7, 0.83, 0.96]
      const idx = stops.findIndex(v => t < v)
      frame = 16 + (idx >= 0 ? idx : 7)
    } else if (ageReact < 1.15 && !engine.calm) {
      // A slow blink and a look away for a guarded reply, not a blush.
      frame = a.react === engine.guardedAt
        ? ageReact < 0.14 ? 1 : ageReact < 0.55 ? 2 : 3
        : ageReact < 0.22 ? 12 : ageReact < 0.48 ? 13 : ageReact < 0.92 ? 14 : 15
    } else if (a.mode === 'catch' || (engine.room && T < 2.6 && a.mode === 'watch' && !a.moving)) {
      frame = 16
    } else if (a.moving || a.running) {
      const f = a.stride % 1
      const stops = [0.14, 0.25, 0.37, 0.5, 0.64, 0.75, 0.87, 1]
      const idx = stops.findIndex(v => f < v)
      frame = 4 + (idx >= 0 ? idx : 0)
    } else {
      const beat = T % 3.7
      frame = engine.calm ? 0 : beat < 1.38 ? 0 : beat < 2.46 ? 1 : beat < 2.56 ? 2 : 3
    }
    if (cover) frame = (cover.look ?? 0) > 0.32 ? (T % 2.9 < 0.14 ? 2 : 1) : 16

    // Dynamic drop shadow projected straight onto whichever ledge is beneath her in midair!
    let shadowY = air ? engine.ledges[0].y : a.y
    if (air) {
      for (const l of engine.ledges) {
        if (l.y >= a.y && a.x >= l.a && a.x <= l.b) shadowY = Math.min(shadowY, l.y)
      }
    }
    if (!cover) {
      const heightRatio = clamp(1 - (shadowY - a.y) / 340, 0.38, 1)
      this.ellipse(
        g,
        a.x,
        shadowY + 1,
        side * 0.22 * heightRatio,
        4.5 * heightRatio,
        `rgba(14, 10, 18, ${(air ? 0.26 : 0.42) * heightRatio})`,
      )
    }

    // Expressive athletic squash/stretch & velocity tilt
    let sx = 1
    let sy = 1
    let tilt = 0
    if (a.coil) {
      const u = clamp((T - a.coil.start) / a.coil.duration, 0, 1)
      sx = 1 + 0.16 * u
      sy = 1 - 0.18 * u
      tilt = 0.08 * u
    } else if (air) {
      const speedNorm = clamp(-a.vy / 720, -1, 1)
      sy = 1 + Math.abs(speedNorm) * 0.14
      sx = 1 - Math.abs(speedNorm) * 0.09
      tilt = clamp(-speedNorm * 0.22, -0.24, 0.2)
    } else if (a.settle > 0) {
      const u = clamp((T - a.land) / a.settle, 0, 1)
      const bounce = Math.sin(u * Math.PI)
      sx = 1 + bounce * 0.18
      sy = 1 - bounce * 0.18
    } else if (a.skid) {
      sx = 1.08
      sy = 0.92
      tilt = -0.22
    } else if (a.running) {
      const bob = Math.sin(a.cycle * Math.PI * 4)
      tilt = 0.13 + bob * 0.04
      sy = 1 + bob * 0.04
      sx = 1 - bob * 0.03
    }

    g.save()
    if (cover) {
      g.translate(a.x + engine.lookOutOffset(cover), a.y)
      g.rotate((cover.side ?? 1) * 0.28 * (cover.look ?? 0))
    } else {
      g.translate(a.x, a.y)
    }

    const sheet = this.sprite
    const baseRight = (sheet?.baseFacing ?? 'right') === 'right'
    const facingRight = a.face === 1
    const mirror = facingRight !== baseRight
    g.scale(a.face, 1)
    g.rotate(tilt)
    g.scale(sx, sy)
    g.scale(a.face * (mirror ? -1 : 1), 1)

    if (sheet && sheet.image.complete && sheet.image.naturalWidth > 0) {
      const dy = frame >= 4 && frame < 12 ? [0, 1, 0, -1, 0, 1, 0, -1][frame - 4] * (side / 256) : 0
      if (sheet.fallbackOnly || sheet.frameCount <= 1) {
        g.drawImage(sheet.image, -side / 2, -foot + dy, side, side)
      } else {
        const col = frame % sheet.columns
        const row = Math.floor(frame / sheet.columns)
        g.drawImage(
          sheet.image,
          col * sheet.frameWidth,
          row * sheet.frameHeight,
          sheet.frameWidth,
          sheet.frameHeight,
          -side / 2,
          -foot + dy,
          side,
          side,
        )
      }
    } else {
      this.roundBox(g, -20, -68, 40, 62, 14, '#3f7662', '#1d362d', 2)
      this.ellipse(g, 0, -76, 17, 16, '#f5d9bf', '#5c382c', 2)
    }
    g.restore()

    // A brief glint by her gaze on a warm reply, after the atlas roll settles.
    const glint = engine.T - engine.interestedAt
    if (!engine.calm && !air && !cover && !a.tumble && glint >= 0 && glint < 1.1) {
      const pulse = Math.sin(glint * Math.PI / 1.1)
      g.save()
      g.translate(a.x + side * 0.26 * a.face, a.y - side * 0.68)
      this.glow(g, 0, 0, 17 * pulse, 'rgba(251, 217, 108, 0.48)')
      g.scale(pulse, pulse)
      g.fillStyle = '#fff2a3'
      g.beginPath()
      g.moveTo(0, -9)
      g.quadraticCurveTo(1, -1, 7, 0)
      g.quadraticCurveTo(1, 1, 0, 9)
      g.quadraticCurveTo(-1, 1, -7, 0)
      g.quadraticCurveTo(-1, -1, 0, -9)
      g.fill()
      g.restore()
    }
  }

  private drawTray(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine): void {
    const tr = engine.tray
    const tw = engine.trayHalfW
    const T = engine.T
    const flipAge = T - tr.flipT
    const scY = !engine.calm && flipAge < 0.26 ? Math.max(0.08, Math.abs(Math.cos((flipAge / 0.26) * Math.PI))) : 1
    const bumpSc = T - tr.bump < 0.14 ? 0.85 : 1
    const raised = engine.grip?.kind === 'tray'

    // Subtle target drop outline when player drags the bamboo tray to another shelf
    if (raised && engine.grip) {
      const l = engine.ledges[engine.grip.slot] ?? engine.ledges[0]
      const sx = clamp(tr.x, l.a + tw, l.b - tw)
      this.roundBox(g, sx - tw, l.y - 22, tw * 2, 20, 9, 'rgba(232, 198, 128, 0.2)', '#e6c278', 1.6)
    }

    const drawW = tw * 2.16
    const drawH = drawW * (124 / 280)

    g.save()
    this.ellipse(g, tr.x, tr.y + 18, tw * 0.86, 4.5, 'rgba(14, 10, 18, 0.44)')
    g.translate(tr.x, tr.y + 4)
    g.scale(raised ? 1.06 : 1, scY * bumpSc)

    const drewTray = this.drawProp(
      g,
      tr.soft ? 'tray-soft' : 'tray-hard',
      -drawW / 2,
      -drawH * 0.56,
      drawW,
      drawH,
    )
    if (!drewTray) {
      this.roundBox(
        g,
        -tw,
        -10,
        tw * 2,
        16,
        7,
        tr.soft ? '#69a76a' : '#8d3646',
        '#382528',
        1.8,
      )
    }

    // Small tasteful apothecary seal tag on front rim so 软/硬 state reads clearly without looking plastic
    const badgeW = 24
    const badgeH = 16
    this.roundBox(
      g,
      -badgeW / 2,
      drawH * 0.16,
      badgeW,
      badgeH,
      5,
      tr.soft ? this.palette.sealSoftBg : this.palette.sealHardBg,
      this.palette.sealBorder,
      1.2,
    )
    g.fillStyle = '#faf0d7'
    g.font = '600 10.5px "PingFang SC", "Hiragino Sans GB", sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(tr.soft ? '软' : '硬', 0, drawH * 0.16 + badgeH / 2 + 0.5)
    g.restore()
  }

  private drawSeedOrFlower(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine): void {
    const b = engine.seed
    const T = engine.T

    // Subtle warm amber-gold flight comet trail
    if (!engine.calm && !b.flower) {
      for (const dot of engine.trail) {
        const w = clamp(1 - (T - dot.t) / 0.24, 0, 1)
        g.save()
        g.globalAlpha = w * 0.34
        this.ellipse(g, dot.x, dot.y, 7.5 * w, 7.5 * w, '#efd182')
        g.restore()
      }
    }

    g.save()
    if (b.flower) {
      const flowerH = engine.small ? 56 : 68
      const flowerW = flowerH * (133 / 180)
      g.translate(b.x, b.y + 12)
      const z = engine.calm ? 1 : clamp((T - b.open) * 3, 0, 1)
      g.scale(z, z)
      this.glow(g, 0, -flowerH * 0.62, engine.small ? 40 : 52, 'rgba(248, 198, 146, 0.34)')
      g.rotate(engine.calm ? 0 : Math.sin(T * 2.6) * 0.08)
      if (!this.drawProp(g, 'flower', -flowerW / 2, -flowerH, flowerW, flowerH)) {
        this.ellipse(g, 0, -34, 16, 16, '#f2a490', '#6d3430', 1.6)
      }
      g.restore()
      return
    }

    const seedH = engine.small ? 42 : 50
    const seedW = seedH * (96 / 144)
    this.glow(g, b.x, b.y, engine.small ? 30 : 38, 'rgba(246, 204, 108, 0.36)')
    g.translate(b.x, b.y)
    g.rotate(clamp(b.vx * 0.00065, -0.45, 0.45))
    const sc = engine.grip?.kind === 'seed' ? 1.14 : 1
    g.scale(sc, sc)
    if (!this.drawProp(g, 'seed', -seedW / 2, -seedH * 0.62, seedW, seedH)) {
      this.ellipse(g, 0, 0, 13, 13, '#e8bc5c', '#5c3420', 1.6)
    }
    g.restore()
  }

  private drawButterfly(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine): void {
    const m = engine.moth
    if (!m) return
    const T = engine.T
    const wingH = engine.small ? 32 : 38
    const wingW = wingH * (92 / 146)

    g.save()
    this.glow(g, m.x, m.y, 26, 'rgba(148, 224, 214, 0.24)')
    g.translate(m.x, m.y)
    g.rotate(0.24 * Math.sin(T * 4.5))
    const flap = 0.54 + 0.44 * Math.sin(T * (engine.flight?.pin ? 5.5 : 22))

    let drewSprite = false
    for (const side of [1, -1]) {
      g.save()
      g.scale(side * flap, 1)
      if (this.drawProp(g, 'butterfly-wing', 0, -wingH * 0.52, wingW, wingH)) {
        drewSprite = true
      }
      g.restore()
    }

    if (!drewSprite) {
      for (const side of [1, -1]) {
        g.save()
        g.scale(side * flap, 1)
        const wing = new Path2D('M0 0 Q9 -18 20 -11 Q20 0 8 2 Q21 6 11 13 Q3 14 0 1')
        g.fillStyle = '#89cbc4'
        g.fill(wing)
        g.strokeStyle = '#254246'
        g.lineWidth = 1.6
        g.stroke(wing)
        g.restore()
      }
    }

    // Slender dark-ink butterfly body & delicate curved antennae
    this.ellipse(g, 0, 1, 1.9, 6.8, '#362728')
    g.strokeStyle = '#362728'
    g.lineWidth = 1.1
    g.beginPath()
    g.moveTo(-0.5, -5.5)
    g.quadraticCurveTo(-4, -12, -7, -11)
    g.moveTo(0.5, -5.5)
    g.quadraticCurveTo(4, -12, 7, -11)
    g.stroke()
    g.restore()
  }

  private drawSwallow(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine): void {
    const sw = engine.toys.swallow
    if (!sw) return
    const f = clamp((engine.T - sw.start) / sw.span, 0, 1)
    const x = sw.fromX + (sw.toX - sw.fromX) * f
    const y = sw.fromY + (sw.toY - sw.fromY) * f - Math.min(engine.H * 0.18, 120) * Math.sin(f * Math.PI)
    const size = engine.small ? 38 : 46

    g.save()
    g.translate(x, y)
    g.rotate(0.22 * Math.sin(10 * f) - 0.36 * Math.cos(f * Math.PI))
    g.scale(sw.dir, 1)
    if (!this.drawProp(g, 'swallow', -size / 2, -size / 2, size, size)) {
      g.beginPath()
      g.moveTo(16, 0)
      g.lineTo(-13, -9)
      g.lineTo(-7, 0)
      g.lineTo(-13, 9)
      g.closePath()
      g.fillStyle = '#f3e6cc'
      g.fill()
      g.strokeStyle = '#4a3028'
      g.lineWidth = 1.5
      g.stroke()
    }
    g.restore()
  }

  private drawPetals(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine): void {
    for (const q of engine.petals) {
      g.save()
      g.globalAlpha = Math.min(1, q.life * 2.4)
      g.translate(q.x, q.y)
      g.rotate(q.angle)
      g.scale(0.48 + 0.52 * Math.abs(Math.cos(q.angle)), 1)
      // Cel-shaded peony petal matching flower sprite palette
      g.beginPath()
      g.moveTo(0, -7)
      g.bezierCurveTo(5.5, -5, 5.5, 4, 0, 7.5)
      g.bezierCurveTo(-5.5, 4, -5.5, -5, 0, -7)
      g.fillStyle = this.palette.petalFill
      g.fill()
      g.strokeStyle = this.palette.petalStroke
      g.lineWidth = 1
      g.stroke()
      g.restore()
    }
  }

  private drawParticles(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine): void {
    for (const p of engine.particles) {
      g.save()
      g.globalAlpha = clamp(p.life * 1.9, 0, 0.92)
      g.translate(p.x, p.y)
      // Soft antique-gold firefly / dust mote with warm core instead of harsh neon polygons
      const r = Math.max(1.6, p.r * 0.72)
      g.fillStyle = p.c
      g.beginPath()
      g.arc(0, 0, r, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = 'rgba(255, 250, 230, 0.85)'
      g.beginPath()
      g.arc(-r * 0.22, -r * 0.22, r * 0.45, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
  }

  private drawSpeechBubble(g: CanvasRenderingContext2D, engine: ChatAcrobatEngine): void {
    const a = engine.actor
    g.save()
    g.font = '600 13px "PingFang SC", "Hiragino Sans GB", sans-serif'
    const textW = Math.min(236, g.measureText(a.text).width)
    // Keep the top right corner free for the compact toolbar, including while airborne.
    const left = engine.room ? 9 : 12
    const right = engine.room ? engine.W - 174 : engine.W - 12
    const w = engine.room ? Math.min(textW + 24, Math.max(60, right - left)) : textW + 28
    const h = 32
    const x = clamp(a.x - w / 2, left, right - w)
    const y = engine.room ? 10 : clamp(a.y - (engine.small ? 124 : 142) * engine.scaleM, 14, engine.H - 76)
    const tailX = clamp(a.x, x + 16, x + w - 16)

    // Soft cast shadow under parchment tag
    g.save()
    g.shadowColor = 'rgba(16, 12, 18, 0.34)'
    g.shadowBlur = 10
    g.shadowOffsetY = 3
    const bgGrad = g.createLinearGradient(0, y, 0, y + h)
    bgGrad.addColorStop(0, this.palette.bubbleBgTop)
    bgGrad.addColorStop(1, this.palette.bubbleBgBottom)
    this.roundBox(g, x, y, w, h, 14, bgGrad, this.palette.bubbleBorder, 1.7)
    g.restore()

    // Subtle inner antique-gold hairline border matching character theme
    this.roundBox(g, x + 2.5, y + 2.5, w - 5, h - 5, 11.5, undefined, this.palette.bubbleInnerBorder, 1)

    // Tiny inked speech pointer tail aiming toward Maomao
    g.beginPath()
    g.moveTo(tailX - 5, y + h - 1)
    g.lineTo(tailX, y + h + 6)
    g.lineTo(tailX + 5, y + h - 1)
    g.closePath()
    g.fillStyle = this.palette.bubbleBgBottom
    g.fill()
    g.strokeStyle = this.palette.bubbleBorder
    g.lineWidth = 1.6
    g.beginPath()
    g.moveTo(tailX - 5, y + h)
    g.lineTo(tailX, y + h + 6)
    g.lineTo(tailX + 5, y + h)
    g.stroke()

    g.fillStyle = this.palette.bubbleText
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(a.text, x + w / 2, y + h / 2 + 0.5, w - 16)
    g.restore()
  }

  private roundBox(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill?: string | CanvasGradient,
    stroke?: string,
    lw = 1.5,
  ): void {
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

  private ellipse(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    rx: number,
    ry: number,
    fill?: string | CanvasGradient,
    stroke?: string,
    lw = 1.5,
  ): void {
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

  private glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, rgba: string): void {
    const v = g.createRadialGradient(x, y, 0, x, y, r)
    v.addColorStop(0, rgba)
    v.addColorStop(1, 'rgba(255, 240, 170, 0)')
    g.fillStyle = v
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
}
