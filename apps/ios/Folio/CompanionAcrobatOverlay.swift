import SwiftUI
import UIKit

/// Full-screen native SwiftUI acrobatic stage layered directly on top of the Folio iOS chat view.
/// Renders Maomao's official 24-frame atlas alongside the matched cel-shaded apothecary prop atlas,
/// passing ALL touches outside Maomao and her toys cleanly through to ScrollView & Composer.
struct CompanionAcrobatOverlay: View {
  let context: CompanionContext
  let readingHistory: Bool
  let hasConversation: Bool
  let composerTopY: CGFloat?
  let sentTick: Int

  @Environment(\.scenePhase) private var phase
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @AppStorage("folio.chat-companion.hidden") private var hidden = false
  @AppStorage("folio.acrobat.showToys") private var showToys = true
  @State private var assets: CompanionAssets?
  @State private var bundledFrames: [CGImage] = []
  @State private var listed = false
  @State private var engine = CompanionAcrobatEngine()
  @State private var lastTick: Date?
  @State private var traySoft = true
  @State private var ambientOpacity: Double = 1.0
  @State private var lastInteractAt: Date = .distantPast

  var body: some View {
    GeometryReader { proxy in
      ZStack(alignment: .topTrailing) {
        if !hidden && listed {
          TimelineView(.animation(paused: phase != .active || reduceMotion)) { timeline in
            Canvas { ctx, size in
              drawStage(ctx: &ctx, size: size)
            }
            .onChange(of: timeline.date) { _, now in
              let dt = lastTick.map { now.timeIntervalSince($0) } ?? (1.0 / 60.0)
              lastTick = now
              engine.rebuildLedges(size: proxy.size, composerTopY: composerTopY)
              engine.calm = reduceMotion
              engine.quietTyping = context.focused || readingHistory
              engine.showToys = showToys
              engine.step(dt)
              if traySoft != engine.traySoft { traySoft = engine.traySoft }
              let recentTouch = now.timeIntervalSince(lastInteractAt) < 4.5
              let targetAlpha = recentTouch ? 1.0 : (readingHistory ? 0.44 : (hasConversation ? 0.66 : 1.0))
              ambientOpacity += (targetAlpha - ambientOpacity) * 0.16
            }
          }
          .allowsHitTesting(false)

          // Selective UIKit touch passthrough: ONLY claims hits on Maomao, seed, tray, butterfly, toys, or shelves!
          AcrobatPassthroughTouchLayer(engine: engine) {
            lastInteractAt = .now
          }
        }

        // Compact inline floating control bar right inside the chat view — zero page switching!
        if listed {
          let theme = CompanionAcrobatTheme.theme(for: context.key)
          HStack(spacing: 6) {
            if hidden {
              Button("唤出\(context.name)") { hidden = false }
                .accessibilityIdentifier("companion-show")
            } else {
              Button("抛种子") {
                lastInteractAt = .now
                engine.tossSeed()
              }
              Button(traySoft ? "软垫" : "硬弹") {
                lastInteractAt = .now
                engine.flipTray()
                traySoft = engine.traySoft
              }
              Button("逗\(context.name)") {
                lastInteractAt = .now
                engine.tease()
              }
              Button(showToys ? (theme?.toysLabel ?? "小物") : "仅种子") {
                lastInteractAt = .now
                showToys.toggle()
              }
              Button("收起") { hidden = true }
                .accessibilityIdentifier("companion-hide")
            }
          }
          .font(.caption.weight(.medium))
          .foregroundStyle(Color(red: 246 / 255, green: 234 / 255, blue: 212 / 255))
          .padding(.horizontal, 10)
          .padding(.vertical, 6)
          .background(Color(red: 24 / 255, green: 31 / 255, blue: 39 / 255).opacity(0.88), in: Capsule())
          .overlay(Capsule().strokeBorder(Color(red: 216 / 255, green: 180 / 255, blue: 116 / 255).opacity(0.36), lineWidth: 1))
          .padding(.top, 6)
          .padding(.trailing, 12)
          .accessibilityIdentifier("companion-acrobat-bar")
        }
      }
      .onAppear {
        let activeTheme = CompanionAcrobatTheme.theme(for: context.key) ?? .maomao
        engine.theme = activeTheme
        engine.rebuildLedges(size: proxy.size, composerTopY: composerTopY)
        engine.calm = reduceMotion
        if let atlasName = activeTheme.bundledCharacterAtlasName, bundledFrames.isEmpty {
          bundledFrames = CompanionAcrobatPropAtlas.bundledCharacterFrames(baseName: atlasName)
        }
      }
      .onChange(of: proxy.size) { _, nextSize in
        engine.rebuildLedges(size: nextSize, composerTopY: composerTopY)
      }
      .onChange(of: composerTopY) { _, nextY in
        engine.rebuildLedges(size: proxy.size, composerTopY: nextY)
      }
      .onChange(of: sentTick) { _, _ in
        if !hidden && listed { engine.onChatSent() }
      }
      .task(id: [phase == .active, hidden]) {
        guard phase == .active else { return }
        let entry = try? await CompanionStore.shared.entry(for: context.key)
        guard !Task.isCancelled else { return }
        listed = entry != nil || CompanionAcrobatTheme.isSupported(context.key)
        guard let entry, !hidden else { return }
        if assets?.pack.matches(entry) == true { return }
        if let loaded = try? await CompanionStore.shared.load(entry), !Task.isCancelled {
          assets = loaded
        }
      }
    }
  }

  private func drawProp(_ key: String, in ctx: inout GraphicsContext, rect: CGRect) -> Bool {
    let baseName = CompanionAcrobatTheme.theme(for: context.key)?.propAtlasBaseName ?? "acrobat-props"
    guard let cg = CompanionAcrobatPropAtlas.atlas(for: baseName).image(for: key) else { return false }
    ctx.draw(Image(decorative: cg, scale: 2), in: rect)
    return true
  }

  private func drawStage(ctx: inout GraphicsContext, size: CGSize) {
    // 1–3. Side shelves, corner curtains & toys soften automatically during multi-turn reading/scrolling
    ctx.drawLayer { ambient in
      ambient.opacity = ambientOpacity
      for l in engine.ledges where l.visibleShelf && l.id != 3 {
        let drawW = (l.b - l.a) + 8
        let drawH = min(42, max(26, drawW * (98.0 / 420.0)))
        let rect = CGRect(x: l.a - 4, y: l.y - 3, width: drawW, height: drawH)
        if !drawProp("shelf", in: &ambient, rect: rect) {
          let fallback = CGRect(x: l.a, y: l.y - 2, width: l.b - l.a, height: 9)
          ambient.fill(Path(roundedRect: fallback, cornerRadius: 4), with: .color(Color(red: 0.56, green: 0.34, blue: 0.22).opacity(0.88)))
        }
      }

      for k in [1, 2] where engine.ledges.indices.contains(k) {
        if engine.hidingLedge == k { continue }
        drawCurtain(ctx: &ambient, ledgeIndex: k)
      }

      if engine.showToys {
        drawToys(ctx: &ambient)
      }
    }

    // 4. Maomao with drop shadow + parabolic jump squash/stretch using Folio's approved atlas!
    drawMaomao(ctx: &ctx)

    if let hideK = engine.hidingLedge, engine.ledges.indices.contains(hideK) {
      drawCurtain(ctx: &ctx, ledgeIndex: hideK)
    }

    // 5. Draggable hand-woven bamboo tray (soft sage cushion / hard plum lacquer drum)
    drawTray(ctx: &ctx)

    // 6. Spirit golden seed / blooming apothecary peony
    drawSeedOrFlower(ctx: &ctx)

    // 7. Flapping jade swallowtail butterfly
    drawButterfly(ctx: &ctx)

    // 8. Warm gold dust & firefly particles
    for p in engine.particles {
      let r = Double((p.colorHex >> 16) & 0xFF) / 255.0
      let g = Double((p.colorHex >> 8) & 0xFF) / 255.0
      let b = Double(p.colorHex & 0xFF) / 255.0
      let rad = max(1.6, p.r * 0.72)
      ctx.fill(
        Path(ellipseIn: CGRect(x: p.x - rad, y: p.y - rad, width: rad * 2, height: rad * 2)),
        with: .color(Color(red: r, green: g, blue: b).opacity(min(0.9, p.life * 2)))
      )
    }

    // 9. Refined warm-parchment apothecary speech tag with pointer tail
    if engine.hidingLedge == nil && engine.time < engine.speechUntil && !engine.speech.isEmpty && !engine.calm {
      drawSpeechBubble(ctx: &ctx, size: size)
    }
  }

  private func drawCurtain(ctx: inout GraphicsContext, ledgeIndex k: Int) {
    let l = engine.ledges[k]
    let side: CGFloat = k == 1 ? 1 : -1
    let ch: CGFloat = 104
    let cw: CGFloat = ch * (170.0 / 290.0)

    ctx.drawLayer { layer in
      layer.translateBy(x: k == 1 ? l.a - 4 : l.b + 4, y: l.y - 2)
      layer.scaleBy(x: side, y: 1)
      let rect = CGRect(x: -4, y: -ch, width: cw, height: ch)
      if !drawProp("curtain", in: &layer, rect: rect) {
        layer.fill(Path(roundedRect: rect, cornerRadius: 6), with: .color(Color(red: 0.16, green: 0.36, blue: 0.35).opacity(0.9)))
      }

      // Live backlit silhouette of the hanging herb doll projected onto the left curtain when lamp is lit
      if k == 1 && engine.lampLit && engine.showToys {
        layer.drawLayer { shadow in
          shadow.clip(to: Path(roundedRect: CGRect(x: cw * 0.1, y: -ch * 0.88, width: cw * 0.72, height: ch * 0.76), cornerRadius: 6))
          shadow.translateBy(x: cw * 0.45 + sin(engine.dollAngle) * 10, y: -ch * 0.52)
          shadow.rotate(by: .radians(Double(engine.dollAngle) * 1.1))
          shadow.fill(Path(ellipseIn: CGRect(x: -9, y: -22, width: 18, height: 18)), with: .color(.black.opacity(0.36)))
          var body = Path()
          body.move(to: CGPoint(x: -7, y: -4))
          body.addLine(to: CGPoint(x: 7, y: -4))
          body.addLine(to: CGPoint(x: 12, y: 16))
          body.addLine(to: CGPoint(x: -12, y: 16))
          body.closeSubpath()
          shadow.fill(body, with: .color(.black.opacity(0.36)))
        }
      }
    }
  }

  private func drawToys(ctx: inout GraphicsContext) {
    guard engine.ledges.count >= 3 else { return }
    let l1 = engine.ledges[1]
    let l2 = engine.ledges[2]

    // 1. Octagonal Firefly Lantern on left shelf
    let lampH: CGFloat = 52
    let lampW: CGFloat = lampH * (96.0 / 184.0)
    if engine.lampLit {
      ctx.fill(
        Path(ellipseIn: CGRect(x: engine.lampX - 36, y: l1.y - lampH * 0.5 - 36, width: 72, height: 72)),
        with: .color(Color(red: 1.0, green: 0.88, blue: 0.52).opacity(0.2))
      )
    }
    let lampRect = CGRect(x: engine.lampX - lampW * 0.5, y: l1.y - lampH + 1, width: lampW, height: lampH)
    if !drawProp(engine.lampLit ? "lamp-lit" : "lamp-off", in: &ctx, rect: lampRect) {
      ctx.fill(Path(roundedRect: lampRect, cornerRadius: 6), with: .color(Color(red: 0.92, green: 0.82, blue: 0.52).opacity(0.75)))
    }

    // 2. Hanging handmade cloth-and-straw herb doll tied cleanly to curtain rod height
    let anchorY = l1.y - 96
    let bx = engine.dollX + sin(engine.dollAngle) * 32
    let by = anchorY + cos(engine.dollAngle) * 32
    ctx.fill(Path(ellipseIn: CGRect(x: engine.dollX - 3, y: anchorY - 3, width: 6, height: 6)), with: .color(Color(red: 0.84, green: 0.67, blue: 0.38)))
    var rope = Path()
    rope.move(to: CGPoint(x: engine.dollX, y: anchorY))
    rope.addLine(to: CGPoint(x: bx, y: by + 2))
    ctx.stroke(rope, with: .color(Color(red: 0.23, green: 0.15, blue: 0.13)), lineWidth: 2.2)
    ctx.stroke(rope, with: .color(Color(red: 0.73, green: 0.58, blue: 0.39)), lineWidth: 1.1)

    let dollH: CGFloat = 52
    let dollW: CGFloat = dollH * (109.0 / 186.0)
    ctx.drawLayer { layer in
      layer.translateBy(x: bx, y: by)
      layer.rotate(by: .radians(Double(engine.dollAngle)))
      let dollRect = CGRect(x: -dollW * 0.5, y: -3, width: dollW, height: dollH)
      if !drawProp("doll", in: &layer, rect: dollRect) {
        layer.fill(Path(ellipseIn: CGRect(x: -10, y: 8, width: 20, height: 18)), with: .color(Color(red: 0.94, green: 0.88, blue: 0.78)))
      }
    }

    // 3. Bamboo pinwheel stand + rotating folded-paper blades
    let standH: CGFloat = 50
    let standW: CGFloat = standH * (54.0 / 196.0)
    let bladeSize: CGFloat = 46
    let standRect = CGRect(x: engine.millX - standW * 0.5, y: l2.y - standH + 1, width: standW, height: standH)
    _ = drawProp("windmill-stand", in: &ctx, rect: standRect)

    ctx.drawLayer { layer in
      layer.translateBy(x: engine.millX, y: l2.y - standH * 0.87)
      layer.rotate(by: .radians(Double(engine.millAngle)))
      let bladeRect = CGRect(x: -bladeSize * 0.5, y: -bladeSize * 0.5, width: bladeSize, height: bladeSize)
      if !drawProp("windmill-blades", in: &layer, rect: bladeRect) {
        for i in 0..<4 {
          layer.rotate(by: .radians(.pi / 2))
          var blade = Path()
          blade.move(to: .zero)
          blade.addLine(to: CGPoint(x: 18, y: -6))
          blade.addLine(to: CGPoint(x: 13, y: 8))
          blade.closeSubpath()
          layer.fill(blade, with: .color(i % 2 == 0 ? Color(red: 0.87, green: 0.69, blue: 0.39) : Color(red: 0.66, green: 0.28, blue: 0.34)))
        }
      }
    }
  }

  private func drawMaomao(ctx: inout GraphicsContext) {
    var shadowY = engine.jumpState != nil ? engine.ledges[0].y : engine.y
    if engine.jumpState != nil {
      for l in engine.ledges where l.y >= engine.y && engine.x >= l.a && engine.x <= l.b {
        shadowY = min(shadowY, l.y)
      }
    }
    ctx.fill(
      Path(ellipseIn: CGRect(x: engine.x - 20, y: shadowY - 2, width: 40, height: 7)),
      with: .color(.black.opacity(engine.jumpState != nil ? 0.24 : 0.38))
    )

    ctx.drawLayer { layer in
      layer.translateBy(x: engine.x, y: engine.y)
      var sx: CGFloat = 1
      var sy: CGFloat = 1
      var tilt: CGFloat = 0
      if engine.coilState != nil {
        sx = 1.14; sy = 0.84
      } else if engine.jumpState != nil {
        sx = 0.92; sy = 1.12; tilt = min(0.22, max(-0.22, engine.vy / 2800))
      } else if engine.skidState != nil {
        sx = 1.08; sy = 0.92; tilt = -0.18
      } else if engine.running {
        tilt = 0.12
      }
      layer.rotate(by: .radians(Double(tilt * engine.face)))
      layer.scaleBy(x: sx, y: sy)

      if let assets {
        let baseRight = assets.pack.config.baseFacing == "right"
        let mirror = (engine.face >= 0) != baseRight
        if mirror { layer.scaleBy(x: -1, y: 1) }
        let idx = engine.currentFrameIndex(frameCount: assets.frames.count)
        let cg = assets.frames.indices.contains(idx) ? assets.frames[idx] : assets.still
        layer.draw(Image(decorative: cg, scale: 1), in: CGRect(x: -46, y: -90, width: 92, height: 92))
      } else if !bundledFrames.isEmpty {
        if engine.face < 0 { layer.scaleBy(x: -1, y: 1) }
        let idx = engine.currentFrameIndex(frameCount: bundledFrames.count)
        let cg = bundledFrames.indices.contains(idx) ? bundledFrames[idx] : bundledFrames[0]
        layer.draw(Image(decorative: cg, scale: 1), in: CGRect(x: -46, y: -90, width: 92, height: 92))
      } else {
        layer.fill(Path(roundedRect: CGRect(x: -16, y: -58, width: 32, height: 54), cornerRadius: 12),
                   with: .color(Color(red: 0.25, green: 0.46, blue: 0.38)))
        layer.fill(Path(ellipseIn: CGRect(x: -14, y: -78, width: 28, height: 26)),
                   with: .color(Color(red: 0.96, green: 0.85, blue: 0.75)))
      }
    }
  }

  private func drawTray(ctx: inout GraphicsContext) {
    let drawW = engine.trayHalfW * 2.16
    let drawH = drawW * (124.0 / 280.0)
    let flipAge = engine.time - engine.trayFlipTime
    let scY: CGFloat = !engine.calm && flipAge < 0.26 ? max(0.08, abs(cos(CGFloat(flipAge / 0.26) * .pi))) : 1
    let bumpSc: CGFloat = (engine.time - engine.trayBumpTime) < 0.14 ? 0.86 : 1

    ctx.fill(
      Path(ellipseIn: CGRect(x: engine.trayX - engine.trayHalfW * 0.86, y: engine.trayY + 14, width: engine.trayHalfW * 1.72, height: 7)),
      with: .color(.black.opacity(0.42))
    )

    ctx.drawLayer { layer in
      layer.translateBy(x: engine.trayX, y: engine.trayY + 4)
      layer.scaleBy(x: 1, y: scY * bumpSc)
      let trayRect = CGRect(x: -drawW * 0.5, y: -drawH * 0.56, width: drawW, height: drawH)
      if !drawProp(engine.traySoft ? "tray-soft" : "tray-hard", in: &layer, rect: trayRect) {
        layer.fill(
          Path(roundedRect: CGRect(x: -engine.trayHalfW, y: -8, width: engine.trayHalfW * 2, height: 16), cornerRadius: 7),
          with: .color(engine.traySoft ? Color(red: 0.41, green: 0.65, blue: 0.42) : Color(red: 0.55, green: 0.21, blue: 0.27))
        )
      }
      // Subtle apothecary seal badge
      let sealRect = CGRect(x: -11, y: drawH * 0.15, width: 22, height: 15)
      layer.fill(
        Path(roundedRect: sealRect, cornerRadius: 4),
        with: .color(engine.traySoft ? Color(red: 0.13, green: 0.31, blue: 0.24).opacity(0.92) : Color(red: 0.45, green: 0.16, blue: 0.22).opacity(0.92))
      )
      layer.stroke(Path(roundedRect: sealRect, cornerRadius: 4), with: .color(Color(red: 0.87, green: 0.75, blue: 0.52)), lineWidth: 1)
      let label = Text(engine.traySoft ? "软" : "硬").font(.system(size: 9.5, weight: .semibold)).foregroundColor(Color(red: 0.98, green: 0.94, blue: 0.84))
      layer.draw(label, at: CGPoint(x: 0, y: sealRect.midY))
    }
  }

  private func drawSeedOrFlower(ctx: inout GraphicsContext) {
    if engine.seedFlower {
      let flowerH: CGFloat = 58
      let flowerW: CGFloat = flowerH * (133.0 / 180.0)
      ctx.drawLayer { layer in
        layer.translateBy(x: engine.seedX, y: engine.seedY + 12)
        layer.rotate(by: .radians(engine.calm ? 0 : sin(engine.time * 2.6) * 0.08))
        let rect = CGRect(x: -flowerW * 0.5, y: -flowerH, width: flowerW, height: flowerH)
        if !drawProp("flower", in: &layer, rect: rect) {
          layer.fill(Path(ellipseIn: CGRect(x: -16, y: -44, width: 32, height: 32)), with: .color(Color(red: 0.96, green: 0.64, blue: 0.56)))
        }
      }
      return
    }

    let seedH: CGFloat = 42
    let seedW: CGFloat = seedH * (96.0 / 144.0)
    ctx.fill(
      Path(ellipseIn: CGRect(x: engine.seedX - 24, y: engine.seedY - 24, width: 48, height: 48)),
      with: .color(Color(red: 0.96, green: 0.8, blue: 0.42).opacity(0.24))
    )
    ctx.drawLayer { layer in
      layer.translateBy(x: engine.seedX, y: engine.seedY)
      layer.rotate(by: .radians(Double(min(0.45, max(-0.45, engine.seedVx * 0.00065)))))
      let rect = CGRect(x: -seedW * 0.5, y: -seedH * 0.62, width: seedW, height: seedH)
      if !drawProp("seed", in: &layer, rect: rect) {
        layer.fill(Path(ellipseIn: CGRect(x: -12, y: -12, width: 24, height: 24)), with: .color(Color(red: 0.91, green: 0.74, blue: 0.36)))
      }
    }
  }

  private func drawButterfly(ctx: inout GraphicsContext) {
    guard let m = engine.moth else { return }
    let wingH: CGFloat = 32
    let wingW: CGFloat = wingH * (92.0 / 146.0)
    let flap = CGFloat(0.54 + 0.44 * sin(engine.time * 20))

    ctx.drawLayer { layer in
      layer.translateBy(x: m.x, y: m.y)
      layer.rotate(by: .radians(0.22 * sin(engine.time * 4.5)))
      for side in [CGFloat(1), CGFloat(-1)] {
        layer.drawLayer { wingLayer in
          wingLayer.scaleBy(x: side * flap, y: 1)
          let rect = CGRect(x: 0, y: -wingH * 0.52, width: wingW, height: wingH)
          if !drawProp("butterfly-wing", in: &wingLayer, rect: rect) {
            wingLayer.fill(Path(ellipseIn: CGRect(x: 0, y: -10, width: 14, height: 18)), with: .color(Color(red: 0.54, green: 0.8, blue: 0.77)))
          }
        }
      }
      layer.fill(Path(ellipseIn: CGRect(x: -1.8, y: -5.5, width: 3.6, height: 12)), with: .color(Color(red: 0.21, green: 0.15, blue: 0.16)))
    }
  }

  private func drawSpeechBubble(ctx: inout GraphicsContext, size: CGSize) {
    let text = Text(engine.speech).font(.caption.weight(.semibold)).foregroundColor(Color(red: 0.24, green: 0.15, blue: 0.13))
    let bx = min(size.width - 88, max(88, engine.x))
    let by = max(56, engine.y - 108)
    let bgRect = CGRect(x: bx - 80, y: by - 15, width: 160, height: 30)
    ctx.fill(Path(roundedRect: bgRect, cornerRadius: 14), with: .color(Color(red: 0.98, green: 0.94, blue: 0.84).opacity(0.96)))
    ctx.stroke(Path(roundedRect: bgRect, cornerRadius: 14), with: .color(Color(red: 0.24, green: 0.16, blue: 0.15)), lineWidth: 1.5)
    ctx.stroke(Path(roundedRect: bgRect.insetBy(dx: 2.5, dy: 2.5), cornerRadius: 11.5),
               with: .color(Color(red: 0.77, green: 0.6, blue: 0.35).opacity(0.5)), lineWidth: 0.9)
    var tail = Path()
    tail.move(to: CGPoint(x: bx - 5, y: bgRect.maxY - 0.5))
    tail.addLine(to: CGPoint(x: bx, y: bgRect.maxY + 5.5))
    tail.addLine(to: CGPoint(x: bx + 5, y: bgRect.maxY - 0.5))
    tail.closeSubpath()
    ctx.fill(tail, with: .color(Color(red: 0.96, green: 0.9, blue: 0.78)))
    ctx.stroke(tail, with: .color(Color(red: 0.24, green: 0.16, blue: 0.15)), lineWidth: 1.4)
    ctx.draw(text, at: CGPoint(x: bx, y: by))
  }
}

private struct AcrobatPassthroughTouchLayer: UIViewRepresentable {
  let engine: CompanionAcrobatEngine
  let onInteract: () -> Void

  func makeUIView(context: Context) -> AcrobatPassthroughUIView {
    let view = AcrobatPassthroughUIView()
    view.engine = engine
    view.onInteract = onInteract
    return view
  }

  func updateUIView(_ uiView: AcrobatPassthroughUIView, context: Context) {
    uiView.engine = engine
    uiView.onInteract = onInteract
  }
}

private final class AcrobatPassthroughUIView: UIView {
  weak var engine: CompanionAcrobatEngine?
  var onInteract: (() -> Void)?
  private var lastPoint = CGPoint.zero
  private var lastTime: TimeInterval = 0
  private var velocity = CGPoint.zero

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .clear
    isMultipleTouchEnabled = false
  }

  required init?(coder: NSCoder) { nil }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard let engine, engine.hitTest(point) != nil else { return nil }
    return self
  }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let t = touches.first, let engine else { return }
    let pt = t.location(in: self)
    lastPoint = pt
    lastTime = t.timestamp
    velocity = .zero
    if engine.handleTouchBegan(pt) {
      onInteract?()
    }
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let t = touches.first, let engine else { return }
    let pt = t.location(in: self)
    let dt = max(0.016, t.timestamp - lastTime)
    velocity = CGPoint(x: (pt.x - lastPoint.x) / CGFloat(dt), y: (pt.y - lastPoint.y) / CGFloat(dt))
    lastPoint = pt
    lastTime = t.timestamp
    engine.handleTouchMoved(pt)
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let t = touches.first, let engine else { return }
    engine.handleTouchEnded(t.location(in: self), velocity: velocity)
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    guard let t = touches.first, let engine else { return }
    engine.handleTouchEnded(t.location(in: self), velocity: .zero)
  }
}
