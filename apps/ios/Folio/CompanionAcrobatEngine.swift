import CoreGraphics
import Foundation

struct AcrobatLedgeSpec: Equatable, Sendable {
  let id: Int
  let a: CGFloat
  let b: CGFloat
  let y: CGFloat
  let visibleShelf: Bool
}

enum AcrobatHitKind: Equatable, Sendable {
  case cat
  case seed
  case tray
  case moth
  case lamp
  case doll
  case windmill
  case ledge(Int)
}

/// Native Swift 6 full-screen acrobatic physics & autonomous behavior engine for Folio iOS chat screens.
/// Mirrors `别跑，它会听见.html` and Web `ChatAcrobatEngine` (parabolic multi-ledge jumps, sprint + skid,
/// weighted tumble rolls, butterfly chase/perch, bouncing golden seed + soft/hard tray, corner curtains & mini-toys).
@MainActor
final class CompanionAcrobatEngine {
  struct JumpState {
    let x: CGFloat
    let k: Int
    let t: Double
    let startX: CGFloat
    let startY: CGFloat
    let v: CGFloat
    var age: Double
  }

  struct CoilState {
    let end: CGFloat
    let k: Int
    let start: Double
    let duration: Double
    let carry: CGFloat
  }

  struct SkidState {
    let from: CGFloat
    let end: CGFloat
    let slide: Double
    let start: Double
    var dust = false
  }

  struct Particle {
    var x: CGFloat
    var y: CGFloat
    var vx: CGFloat
    var vy: CGFloat
    var r: CGFloat
    var life: Double
    var colorHex: UInt32
  }

  struct Butterfly {
    var x: CGFloat
    var y: CGFloat
    var k: Int
  }

  struct Flight {
    let fromX: CGFloat
    let fromY: CGFloat
    let fromK: Int
    var toX: CGFloat
    var toY: CGFloat
    let toK: Int
    let start: Double
    let span: Double
    let arc: CGFloat
    let until: Double
    var invite = false
    var pin = false
  }

  private static let baseGravity: CGFloat = 1700
  private static let jumpGravity: CGFloat = 2050
  private static let seedRadius: CGFloat = 16

  private(set) var width: CGFloat = 390
  private(set) var height: CGFloat = 760
  private(set) var lastComposerTopY: CGFloat? = nil
  private(set) var trayHalfW: CGFloat = 46
  private(set) var ledges: [AcrobatLedgeSpec] = []
  private(set) var time: Double = 0
  var calm = false
  var showToys = true
  var quietTyping = false
  var theme: CompanionAcrobatTheme = .maomao

  // Maomao actor state
  private(set) var x: CGFloat = 120
  private(set) var y: CGFloat = 400
  private(set) var vx: CGFloat = 0
  private(set) var vy: CGFloat = 0
  private(set) var base: Int = 1
  private(set) var face: CGFloat = 1
  private(set) var jumpState: JumpState?
  private(set) var coilState: CoilState?
  private(set) var skidState: SkidState?
  private(set) var settle: Double = 0
  private(set) var landTime: Double = 0
  private(set) var tumbleStart: Double?
  private(set) var rollFrom: CGFloat = 0
  private(set) var rollLength: CGFloat = 0
  private(set) var running = false
  private(set) var moving = false
  private(set) var stridePhase: Double = 0
  private(set) var runCycle: Double = 0
  private(set) var speech: String = "嘘…别跑，让我抓这颗种子！"
  private(set) var speechUntil: Double = 2.4
  private(set) var reactTime: Double = -9
  private var nextActTime: Double = 0.45
  private var callUntil: Double = 0
  private var callTargetX: CGFloat = 0
  private var callTargetK: Int = 0
  private var lastTapTime: Double = -9
  private(set) var hidingLedge: Int? = nil
  private var hidingLook: CGFloat = 0
  private var hidingWant: CGFloat = 0
  private var hidingEnd: Double = 0
  private var hidingCheck: Double = 0
  private var nextPlanTime: Double = 0.6
  private var activePlanKind: String = ""
  private var activePlanEnd: Double = 0
  private var planTargetX: CGFloat = 0
  private var planTargetK: Int = 0
  private var planLeapAt: Double = 0
  private var learnLevel = 0

  // Seed & soft/hard tray
  private(set) var trayX: CGFloat = 260
  private(set) var trayY: CGFloat = 620
  private(set) var trayBase: Int = 0
  private(set) var traySoft = true
  private(set) var trayFlipTime: Double = -5
  private(set) var trayBumpTime: Double = -5

  private(set) var seedX: CGFloat = 200
  private(set) var seedY: CGFloat = 240
  private(set) var seedVx: CGFloat = -55
  private(set) var seedVy: CGFloat = 10
  private(set) var seedFloor: Int = -1
  private(set) var seedRest: Double = 0
  private(set) var seedFlower = false
  private(set) var seedOpenTime: Double = -5
  private(set) var seedLockUntil: Double = 0
  private(set) var flowers = 0

  // Butterfly & mini toys
  private(set) var moth: Butterfly?
  private(set) var flight: Flight?
  private(set) var lampLit = true
  private(set) var lampX: CGFloat = 130
  private(set) var lampY: CGFloat = 400
  private(set) var dollX: CGFloat = 78
  private(set) var dollY: CGFloat = 360
  private(set) var dollAngle: CGFloat = 0.08
  private(set) var dollAngVel: CGFloat = 0.3
  private(set) var millX: CGFloat = 310
  private(set) var millY: CGFloat = 280
  private(set) var millAngle: CGFloat = 0.2
  private(set) var millSpeed: CGFloat = 0
  private(set) var particles: [Particle] = []

  // Drag grip
  private var gripKind: AcrobatHitKind?
  private var gripOrigin = CGPoint.zero
  private var gripOldBase = 0
  private var gripMoved = false

  // Deterministic LCG & telemetry
  private var rngState: UInt32
  private(set) var jumpsCompleted = 0
  private(set) var skidsCompleted = 0
  private(set) var rollsCompleted = 0
  private(set) var visitedLedges: Set<Int> = [1]
  private(set) var minVisitedY: CGFloat = .greatestFiniteMagnitude
  private(set) var maxVisitedY: CGFloat = 0

  init(size: CGSize = CGSize(width: 390, height: 760), seed: UInt32 = 20261227, reducedMotion: Bool = false, theme: CompanionAcrobatTheme = .maomao) {
    self.rngState = seed == 0 ? 0x9E37_79B9 : seed
    self.calm = reducedMotion
    self.theme = theme
    self.speech = theme.debutLine
    rebuildLedges(size: size)
    resetWorld()
  }

  private func nextRand() -> CGFloat {
    var x = rngState
    x ^= x << 13
    x ^= x >> 17
    x ^= x << 5
    rngState = x
    return CGFloat(x % 1_000_000) / 1_000_000
  }

  private func randRange(_ lo: CGFloat, _ hi: CGFloat) -> CGFloat {
    lo + (hi - lo) * nextRand()
  }

  func rebuildLedges(size: CGSize, composerTopY: CGFloat? = nil) {
    let w = max(280, size.width)
    let h = max(260, size.height)
    let composerChanged: Bool = {
      switch (composerTopY, lastComposerTopY) {
      case let (a?, b?): return abs(a - b) > 2
      case (nil, nil): return false
      default: return true
      }
    }()
    guard abs(w - width) > 1 || abs(h - height) > 1 || composerChanged || ledges.isEmpty else { return }
    let oldW = width
    width = w
    height = h
    lastComposerTopY = composerTopY
    trayHalfW = w < 520 ? 44 : 56

    // Anchor Ground Ledge 0 directly to live ConversationComposer top rim (adapts smoothly to iOS soft keyboard & multiline composer!)
    let fallbackGroundY = h - 78
    let groundY: CGFloat = {
      guard let ct = composerTopY, ct >= 150, ct <= h - 20 else { return fallbackGroundY }
      return ct - 4
    }()
    let shelfLen = max(trayHalfW * 2 + 16, min(w * 0.36, 220))
    let availableAbove = max(140, groundY - 76)
    let leftY = max(135, min(groundY - 72, groundY - min(185, availableAbove * 0.38)))
    let rightY = max(108, min(leftY - 38, groundY - min(250, availableAbove * 0.56)))
    let topY = max(64, rightY - 56)
    let topHalf = min(w * 0.25, 140)

    ledges = [
      AcrobatLedgeSpec(id: 0, a: 10, b: w - 10, y: groundY, visibleShelf: false),
      AcrobatLedgeSpec(id: 1, a: 6, b: 6 + shelfLen, y: leftY, visibleShelf: true),
      AcrobatLedgeSpec(id: 2, a: w - 6 - shelfLen, b: w - 6, y: rightY, visibleShelf: true),
      AcrobatLedgeSpec(id: 3, a: max(28, w * 0.5 - topHalf), b: min(w - 28, w * 0.5 + topHalf), y: topY, visibleShelf: true),
    ]

    if ledges.indices.contains(base) {
      let l = ledges[base]
      let (lo, hi) = bounds(base)
      x = min(hi, max(lo, x / max(1, oldW) * w))
      y = l.y
    }
    setTray(x: trayX / max(1, oldW) * w, k: trayBase)
    syncToyAnchors()
  }

  private func syncToyAnchors() {
    guard ledges.count >= 3 else { return }
    let l1 = ledges[1]
    let l2 = ledges[2]
    lampX = max(l1.a + 24, l1.b - 24)
    lampY = l1.y - 18
    dollX = min(l1.b - 44, l1.a + 72)
    dollY = l1.y - 54
    millX = min(l2.b - 24, l2.a + 32)
    millY = l2.y - 20
  }

  func resetWorld() {
    guard ledges.count >= 3 else { return }
    let l1 = ledges[1]
    let l2 = ledges[2]
    setTray(x: width * 0.72, k: 0)
    traySoft = true
    seedX = min(width - 28, max(width * 0.68, l2.a + 24))
    seedY = max(108, l2.y - 44)
    seedVx = -64
    seedVy = 12
    seedFloor = -1
    seedFlower = false
    x = max(l1.a + 28, l1.b - 44)
    y = l1.y
    base = 1
    face = 1
    vx = 0
    vy = 0
    jumpState = nil
    coilState = nil
    skidState = nil
    tumbleStart = nil
    settle = 0
    hidingLedge = nil
    visitedLedges = [1]
    minVisitedY = l1.y
    maxVisitedY = l1.y
    syncToyAnchors()
    moth = calm ? nil : Butterfly(x: width * 0.56, y: height * 0.34, k: 2)
    flight = nil
  }

  func bounds(_ k: Int) -> (CGFloat, CGFloat) {
    let l = ledges.indices.contains(k) ? ledges[k] : ledges[0]
    let pad = min(28, (l.b - l.a) * 0.25)
    return (max(24, l.a + pad), min(width - 24, l.b - pad))
  }

  func setTray(x targetX: CGFloat, k: Int) {
    let idx = ledges.indices.contains(k) ? k : 0
    let l = ledges[idx]
    trayBase = idx
    trayX = min(l.b - trayHalfW, max(l.a + trayHalfW, targetX))
    trayY = l.y - 18
  }

  func say(_ text: String, duration: Double = 1.7) {
    speech = text
    speechUntil = time + duration
  }

  private func burst(x: CGFloat, y: CGFloat, count: Int, colorHex: UInt32, speed: CGFloat = 140) {
    guard !calm else { return }
    for _ in 0..<count {
      let a = randRange(0, .pi * 2)
      let v = randRange(24, speed)
      particles.append(Particle(
        x: x, y: y, vx: cos(a) * v, vy: sin(a) * v - 50,
        r: randRange(2, 5), life: Double(randRange(0.32, 0.8)), colorHex: colorHex
      ))
    }
    if particles.count > 75 {
      particles.removeFirst(particles.count - 75)
    }
  }

  // ---- Direct User Controls ----

  func tossSeed() {
    let wasFlower = seedFlower
    seedFlower = false
    seedFloor = -1
    seedRest = 0
    seedVx = (width * 0.5 - seedX) * 0.65 + randRange(-150, 150)
    seedVy = -min(980, sqrt(2 * Self.baseGravity * max(110, seedY - height * 0.14)))
    seedLockUntil = time + 0.28
    burst(x: seedX, y: seedY, count: 12, colorHex: 0xFFF3A1, speed: 155)
    nextActTime = time
    callUntil = 0
    if wasFlower { learnLevel = 0; say(theme.tossAgainLine) } else { say(theme.tossSeedLine) }
  }

  func flipTray() {
    if seedFlower { tossSeed() }
    traySoft.toggle()
    trayFlipTime = time
    if seedFloor == 99 && !traySoft {
      seedFloor = -1
      seedY = trayY - Self.seedRadius - 2
      seedVx = (width * 0.5 - trayX) * 0.9
      seedVy = -880
      burst(x: trayX, y: trayY, count: 14, colorHex: 0xFFE391, speed: 155)
      say("哇！弹起来了！")
    }
  }

  func callTo(x targetX: CGFloat, ledge k: Int) {
    let idx = ledges.indices.contains(k) ? k : 0
    let (lo, hi) = bounds(idx)
    callTargetX = min(hi, max(lo, targetX))
    callTargetK = idx
    callUntil = time + 2.6
    hidingLedge = nil
    coilState = nil
    nextActTime = time
    say(theme.calledLine, duration: 1.1)
  }

  func tease() {
    if let hideK = hidingLedge {
      hidingLedge = nil
      face = hideK == 1 ? 1 : -1
      reactTime = time
      nextActTime = time + 0.9
      burst(x: x, y: y - 64, count: 10, colorHex: 0xFFE59B)
      say(theme.foundHidingLine)
      return
    }
    guard jumpState == nil && coilState == nil && skidState == nil && tumbleStart == nil else {
      say(theme.teaseBusyLine, duration: 0.9)
      return
    }
    let l = ledges[base]
    let dir: CGFloat = (l.b - x) > (x - l.a) ? 1 : -1
    let room = dir > 0 ? l.b - x - 34 : x - l.a - 34
    vx = 0
    callUntil = 0
    burst(x: x, y: y - 68, count: 8, colorHex: 0xFFAE85)
    if !calm && (time - lastTapTime) < 1.6 && room > 42 {
      startRoll(dir: dir, length: min(74, room))
      lastTapTime = -9
      say(theme.rollLine, duration: 1.3)
    } else {
      lastTapTime = time
      reactTime = time
      nextActTime = time + 0.85
      say(theme.teaseLine, duration: 1.3)
    }
  }

  func onChatSent() {
    guard !calm else { return }
    let nextK = base == 0 ? 1 : (base == 1 ? 2 : 1)
    let l = ledges[nextK]
    jump(to: (l.a + l.b) * 0.5, ledge: nextK)
    say(theme.chatSentLine, duration: 1.4)
  }

  private func startRoll(dir: CGFloat, length: CGFloat) {
    face = dir
    rollFrom = x
    rollLength = length
    tumbleStart = time
    vx = 0
    rollsCompleted += 1
    burst(x: x, y: y, count: 6, colorHex: 0xF9DC86, speed: 85)
  }

  func toggleLamp() {
    lampLit.toggle()
    burst(x: lampX, y: lampY - 6, count: lampLit ? 10 : 4, colorHex: 0xF4FF78, speed: 85)
    say(lampLit ? theme.lampOnLine : theme.lampOffLine)
  }

  func spinWindmill() {
    millSpeed = -9.2
    dollAngVel -= 3.2
    burst(x: millX, y: millY - 6, count: 9, colorHex: 0xFFE3A8, speed: 105)
    say(theme.windmillLine, duration: 1.4)
  }

  func nudgeDoll() {
    dollAngVel += (nextRand() > 0.5 ? 1 : -1) * 3.2
    burst(x: dollX, y: dollY, count: 6, colorHex: 0xFFCF7D, speed: 80)
    if lampLit { say(theme.dollLine, duration: 1.3) }
  }

  // ---- Selective Hit Testing (keeps ScrollView & Composer 100% pass-through!) ----

  func hitTest(_ pt: CGPoint) -> AcrobatHitKind? {
    if hypot(seedX - pt.x, seedY - (seedFlower ? 18 : 0) - pt.y) < (seedFlower ? 36 : 30) {
      return .seed
    }
    if abs(pt.x - trayX) < trayHalfW + 8 && abs(pt.y - trayY - 4) < 24 {
      return .tray
    }
    if let moth, hypot(moth.x - pt.x, moth.y - pt.y) < 30 {
      return .moth
    }
    if abs(pt.x - x) < 42 && pt.y > y - 108 && pt.y < y + 8 {
      return .cat
    }
    if showToys {
      if hypot(lampX - pt.x, lampY - pt.y) < 26 { return .lamp }
      if hypot(dollX - pt.x, dollY - pt.y) < 28 { return .doll }
      if hypot(millX - pt.x, millY - pt.y) < 30 { return .windmill }
    }
    for l in ledges where l.visibleShelf {
      if pt.x >= l.a && pt.x <= l.b && abs(pt.y - l.y) <= 20 {
        return .ledge(l.id)
      }
    }
    return nil
  }

  func handleTouchBegan(_ pt: CGPoint) -> Bool {
    guard let hit = hitTest(pt) else { return false }
    switch hit {
    case .cat:
      tease()
    case .moth:
      burst(x: pt.x, y: pt.y, count: 14, colorHex: 0x82FFE6)
      callTo(x: pt.x, ledge: moth?.k ?? nearestLedge(pt))
      flight = nil
    case .lamp:
      toggleLamp()
    case .doll:
      nudgeDoll()
    case .windmill:
      spinWindmill()
    case .ledge(let k):
      callTo(x: pt.x, ledge: k)
    case .seed:
      if seedFlower { tossSeed(); return true }
      seedFloor = -1
      seedVx = 0
      seedVy = 0
      gripKind = .seed
      gripOrigin = pt
      gripMoved = false
    case .tray:
      gripKind = .tray
      gripOrigin = pt
      gripOldBase = trayBase
      gripMoved = false
    }
    return true
  }

  func handleTouchMoved(_ pt: CGPoint) {
    guard let gripKind else { return }
    if hypot(pt.x - gripOrigin.x, pt.y - gripOrigin.y) > 6 { gripMoved = true }
    switch gripKind {
    case .seed:
      seedX = min(width - Self.seedRadius, max(Self.seedRadius, pt.x))
      seedY = min(ledges[0].y - Self.seedRadius, max(56, pt.y))
    case .tray:
      trayX = min(width - trayHalfW, max(trayHalfW, pt.x))
      trayY = min(ledges[0].y - 18, max(76, pt.y))
    default:
      break
    }
  }

  func handleTouchEnded(_ pt: CGPoint, velocity: CGPoint) {
    guard let gripKind else { return }
    self.gripKind = nil
    switch gripKind {
    case .tray:
      let targetLedge = nearestLedge(CGPoint(x: trayX, y: trayY + 18))
      setTray(x: trayX, k: targetLedge)
      if !gripMoved { flipTray() }
    case .seed:
      if !gripMoved {
        tossSeed()
      } else {
        seedFloor = -1
        seedVx = min(880, max(-880, velocity.x))
        seedVy = min(920, max(-1020, velocity.y))
        seedLockUntil = time + 0.25
      }
    default:
      break
    }
  }

  private func nearestLedge(_ pt: CGPoint) -> Int {
    var best = 0
    var bestDist = CGFloat.greatestFiniteMagnitude
    for l in ledges {
      let dx = max(l.a - pt.x, 0, pt.x - l.b)
      let d = hypot(dx, l.y - pt.y)
      if d < bestDist { bestDist = d; best = l.id }
    }
    return best
  }

  // ---- Parabolic Jump, Skid & Autonomous Step ----

  func jump(to targetX: CGFloat, ledge k: Int) {
    let idx = ledges.indices.contains(k) ? k : 0
    let (lo, hi) = bounds(idx)
    let end = min(hi, max(lo, targetX))
    let dir: CGFloat = end >= x ? 1 : -1
    let duration = abs(vx) > 180 ? 0.104 : 0.145
    coilState = CoilState(end: end, k: idx, start: time, duration: duration, carry: max(0, vx * dir) * dir)
    face = dir
    running = false
    hidingLedge = nil
  }

  private func takeOff(_ c: CoilState) {
    let dy = ledges[c.k].y - y
    let dx = c.end - x
    let rise: CGFloat = dy == 0 ? min(74, 42 + abs(dx) * 0.28) : dy > 0 ? 54 : min(114, height * 0.14)
    let v = sqrt(2 * Self.jumpGravity * (max(0, -dy) + rise))
    let t = Double((v + sqrt(max(0, v * v + 2 * Self.jumpGravity * dy))) / Self.jumpGravity)
    jumpState = JumpState(x: c.end, k: c.k, t: max(0.08, t), startX: x, startY: y, v: v, age: 0)
    coilState = nil
    vx = dx / CGFloat(max(0.08, t))
    vy = -v
    base = -1
    burst(x: x - face * 12, y: y, count: 5, colorHex: 0xFFBF73, speed: 80)
  }

  func brake() {
    let speed = abs(vx)
    guard speed > 60 else { vx = 0; return }
    let dir: CGFloat = vx >= 0 ? 1 : -1
    let slide = Double(min(0.2, max(0.12, speed / 2100)))
    let (lo, hi) = bounds(base)
    let end = min(hi, max(lo, x + dir * speed * CGFloat(slide) * 0.5))
    skidState = SkidState(from: x, end: end, slide: slide, start: time)
    face = dir
    running = false
    skidsCompleted += 1
    burst(x: x + dir * 20, y: y - 3, count: 5, colorHex: 0xFFE2A9, speed: 70)
  }

  func step(_ rawDt: Double) {
    let clamped = min(0.055, max(0.001, rawDt))
    var rem = clamped
    while rem > 0.0001 {
      let dt = min(1.0 / 120.0, rem)
      substep(dt)
      rem -= dt
    }
  }

  private func substep(_ dt: Double) {
    time += dt
    let fdt = CGFloat(dt)

    // Toys physics
    millSpeed *= exp(-fdt * 0.92)
    if abs(millSpeed) < 0.08 { millSpeed = 0 }
    millAngle = (millAngle + millSpeed * fdt).truncatingRemainder(dividingBy: .pi * 2)
    let windTorque: CGFloat = abs(millSpeed) > 0.8 ? -min(1, abs(millSpeed) / 7) * 5.2 : 0
    dollAngVel += (-22 * sin(dollAngle - 0.06) + windTorque) * fdt
    dollAngVel *= exp(-fdt * 1.4)
    dollAngle = min(0.7, max(-0.7, dollAngle + dollAngVel * fdt))

    stepSeed(fdt)
    stepButterfly(dt)

    let oldX = x
    stepActor(dt, fdt)

    moving = jumpState == nil && skidState == nil && coilState == nil && settle == 0 && tumbleStart == nil && abs(x - oldX) > fdt * 9
    let sprint = moving && abs(vx) > (running ? 150 : 200)
    if sprint {
      let oldC = runCycle
      runCycle = (oldC + Double(abs(x - oldX)) / 145.0).truncatingRemainder(dividingBy: 1)
      if !running || floor(oldC * 2) != floor(runCycle * 2) {
        burst(x: x - face * 18, y: y - 3, count: 2, colorHex: 0xFFD995, speed: 55)
      }
    }
    running = sprint && skidState == nil
    if moving && skidState == nil {
      stridePhase = (stridePhase + min(Double(abs(x - oldX)) / 66.0, dt * 3.0)).truncatingRemainder(dividingBy: 1)
    }

    minVisitedY = min(minVisitedY, y)
    maxVisitedY = max(maxVisitedY, y)

    for i in stride(from: particles.count - 1, through: 0, by: -1) {
      particles[i].x += particles[i].vx * fdt
      particles[i].y += particles[i].vy * fdt
      particles[i].vy += 400 * fdt
      particles[i].life -= dt
      if particles[i].life <= 0 { particles.remove(at: i) }
    }
  }

  private func stepSeed(_ dt: CGFloat) {
    if gripKind == .seed { return }
    if seedFloor == 99 {
      seedX = trayX
      seedY = trayY - Self.seedRadius
      if !seedFlower && gripKind != .tray && time - trayFlipTime > 0.25 {
        seedRest += Double(dt)
        if seedRest > 0.92 {
          seedFlower = true
          seedOpenTime = time
          flowers += 1
          burst(x: seedX, y: seedY, count: 26, colorHex: 0xFFAE95, speed: 210)
          say(theme.bloomLine, duration: 2.0)
        }
      }
      return
    }
    let prevBottom = seedY + Self.seedRadius
    seedVy += Self.baseGravity * dt
    seedY += seedVy * dt
    seedX += seedVx * dt
    seedVx *= 1 - 0.12 * dt
    if seedX < Self.seedRadius || seedX > width - Self.seedRadius {
      seedX = min(width - Self.seedRadius, max(Self.seedRadius, seedX))
      seedVx *= -0.78
    }
    if seedY < 52 { seedY = 52; seedVy = abs(seedVy) * 0.58 }

    var hitK = -1
    var hitY = CGFloat.greatestFiniteMagnitude
    if seedVy > 0 {
      if seedX >= trayX - trayHalfW + 3 && seedX <= trayX + trayHalfW - 3 && prevBottom <= trayY + 4 && seedY + Self.seedRadius >= trayY {
        hitK = 99
        hitY = trayY
      }
      for l in ledges {
        if seedX >= l.a && seedX <= l.b && prevBottom <= l.y + 4 && seedY + Self.seedRadius >= l.y && l.y < hitY {
          hitK = l.id
          hitY = l.y
        }
      }
    }
    seedFloor = -1
    if hitK >= 0 {
      seedY = hitY - Self.seedRadius
      if hitK == 99 {
        trayBumpTime = time
        if traySoft {
          seedFloor = 99; seedVx = 0; seedVy = 0; seedRest = 0
          burst(x: seedX, y: seedY, count: 9, colorHex: 0xB5FF99, speed: 110)
          say("轻轻的…", duration: 1.0)
        } else {
          seedVy = -min(1020, max(760, abs(seedVy) * 1.04))
          seedVx = min(560, max(-560, seedVx * 0.7 + (seedX - trayX) * 4 + randRange(-80, 80)))
          burst(x: seedX, y: seedY, count: 12, colorHex: 0xFFCC71, speed: 145)
          say("咦？盘子！", duration: 0.9)
        }
      } else {
        let impact = seedVy
        seedVy = impact > 155 ? -impact * 0.47 : 0
        seedVx *= impact > 155 ? 0.81 : pow(0.015, dt)
        if seedVy == 0 {
          seedFloor = hitK
          if abs(seedVx) < 8 { seedVx = 0 }
        }
      }
    }
  }

  private func stepButterfly(_ dt: Double) {
    if calm { moth = nil; flight = nil; return }
    if moth == nil { moth = Butterfly(x: width * 0.54, y: height * 0.34, k: 2) }
    guard var m = moth else { return }
    if flight == nil || time >= flight!.until {
      let candidates = ledges.map(\.id).filter { $0 != m.k }
      let nextK = candidates[Int(nextRand() * CGFloat(candidates.count)) % max(1, candidates.count)]
      let l = ledges[nextK]
      let tx = randRange(l.a + 32, l.b - 32)
      let ty = max(66, l.y - randRange(60, 108))
      let span = Double(randRange(1.2, 2.3))
      flight = Flight(fromX: m.x, fromY: m.y, fromK: m.k, toX: tx, toY: ty, toK: nextK,
                      start: time, span: span, arc: randRange(36, 104), until: time + span + 0.6)
    }
    if let fl = flight {
      let f = CGFloat(min(1, max(0, (time - fl.start) / fl.span)))
      let z = f * f * (3 - 2 * f)
      m.x = min(width - 16, max(16, fl.fromX + (fl.toX - fl.fromX) * z + sin(CGFloat(time) * 4) * 12 * z))
      m.y = max(60, fl.fromY + (fl.toY - fl.fromY) * z - fl.arc * sin(.pi * z) + sin(CGFloat(time) * 6) * 9 * z)
      m.k = z > 0.48 ? fl.toK : fl.fromK
      moth = m
    }
  }

  private func stepActor(_ dt: Double, _ fdt: CGFloat) {
    // 1. Active skid
    if var s = skidState {
      let age = time - s.start
      let f = CGFloat(min(1, age / s.slide))
      x = s.from + (s.end - s.from) * f * (2 - f)
      vx = 2 * (s.end - s.from) * (1 - f) / CGFloat(s.slide)
      if age >= s.slide * 0.35 && !s.dust {
        s.dust = true; skidState = s
        burst(x: x + face * 24, y: y - 2, count: 4, colorHex: 0xFFDD9C, speed: 65)
      }
      if age >= s.slide + 0.08 { skidState = nil; vx = 0 }
      return
    }
    // 2. Active coil
    if let c = coilState {
      let elapsed = time - c.start
      vx = c.carry * CGFloat(max(0, 1 - elapsed / c.duration))
      let (lo, hi) = bounds(base)
      x = min(hi, max(lo, x + vx * fdt))
      if elapsed >= c.duration { takeOff(c) }
      return
    }
    // 3. Active parabolic jump!
    if var j = jumpState {
      j.age = min(j.age + dt, j.t)
      let t = CGFloat(j.age)
      x = j.startX + vx * t
      y = j.startY - j.v * t + 0.5 * Self.jumpGravity * t * t
      vy = -j.v + Self.jumpGravity * t
      jumpState = j
      if j.age >= j.t {
        base = j.k
        y = ledges[j.k].y
        x = j.x
        landTime = time
        jumpState = nil
        settle = Double(min(0.19, max(0.12, 0.08 + vy * 0.00011)))
        vx = min(96, max(-96, vx * 0.21))
        vy = 0
        jumpsCompleted += 1
        visitedLedges.insert(j.k)
        burst(x: x, y: y, count: 6, colorHex: 0xFDD089, speed: 90)
      }
      return
    }
    // 4. Landing squash settle
    if settle > 0 {
      let (lo, hi) = bounds(base)
      x = min(hi, max(lo, x + vx * fdt))
      vx *= max(0, 1 - fdt * 23)
      if time - landTime >= settle { settle = 0; vx = 0 }
      return
    }
    // 5. Weighted tumble roll
    if let t0 = tumbleStart {
      let elapsed = time - t0
      if elapsed < 0.96 {
        var u = elapsed
        let frames = [0.11, 0.11, 0.115, 0.12, 0.12, 0.125, 0.13, 0.13]
        let weights: [CGFloat] = [0.02, 0.08, 0.18, 0.24, 0.24, 0.16, 0.06, 0.02]
        var frac: CGFloat = 0
        for i in 0..<8 {
          frac += weights[i] * CGFloat(min(1, max(0, u / frames[i])))
          u -= frames[i]
        }
        let (lo, hi) = bounds(base)
        x = min(hi, max(lo, rollFrom + face * rollLength * frac))
        return
      }
      tumbleStart = nil
    }

    if time < nextActTime { vx = 0; return }

    // 6. Pick autonomous acrobatic destination (butterfly chase, upper shelf vault, curtain peek, or seed)
    var goalX = x
    var goalK = base
    let called = time < callUntil

    if called {
      goalX = callTargetX
      goalK = callTargetK
    } else if !seedFlower && seedFloor >= 0 && seedFloor != 99 {
      goalX = seedX
      goalK = seedFloor
    } else {
      if time >= activePlanEnd && time >= nextPlanTime {
        let roll = nextRand()
        if let m = moth, roll < 0.52 {
          activePlanKind = "chase"
          activePlanEnd = time + 3.8
          planTargetX = m.x
          planTargetK = m.k
          planLeapAt = time + 0.5
        } else if roll < 0.72 {
          activePlanKind = "vault"
          let otherLedges = ledges.map(\.id).filter { $0 != base && (!quietTyping || $0 != 0) }
          let nextK = otherLedges[Int(nextRand() * CGFloat(otherLedges.count)) % max(1, otherLedges.count)]
          let l = ledges[nextK]
          planTargetK = nextK
          planTargetX = randRange(l.a + 32, l.b - 32)
          activePlanEnd = time + 3.2
          if nextK == 3 { say("站高处视野真好！", duration: 1.4) }
        } else if roll < 0.88 {
          activePlanKind = "hide"
          let sideK = nextRand() < 0.5 ? 1 : 2
          let l = ledges[sideK]
          planTargetK = sideK
          planTargetX = sideK == 1 ? l.a + 30 : l.b - 30
          activePlanEnd = time + 4.2
        } else {
          activePlanKind = "roll"
          let l = ledges[base]
          let dir: CGFloat = (l.b - x) > (x - l.a) ? 1 : -1
          let room = dir > 0 ? l.b - x - 34 : x - l.a - 34
          if room > 56 { startRoll(dir: dir, length: min(76, room)) }
          activePlanEnd = time + 1.1
          nextPlanTime = time + 1.4
          return
        }
        nextPlanTime = activePlanEnd + 0.35
      }

      if activePlanKind == "chase", let m = moth {
        goalX = m.x
        goalK = m.k
        if base == m.k && abs(m.x - x) < 76 && time >= planLeapAt {
          planLeapAt = time + 1.5
          jump(to: m.x, ledge: m.k)
          return
        }
      } else if activePlanKind == "hide" {
        goalX = planTargetX
        goalK = planTargetK
        if base == goalK && abs(x - goalX) < 16 {
          hidingLedge = goalK
          hidingLook += (hidingWant - hidingLook) * CGFloat(1 - exp(-dt * 10))
          if time >= hidingCheck {
            hidingWant = hidingWant > 0.5 ? 0 : 0.9
            hidingCheck = time + 0.75
          }
          vx = 0
          return
        }
      } else {
        goalX = planTargetX
        goalK = planTargetK
      }
    }

    if quietTyping && goalK == 0 && !called {
      goalK = x < width * 0.5 ? 1 : 2
      let l = ledges[goalK]
      goalX = (l.a + l.b) * 0.5
    }

    // Cross-ledge jump!
    if goalK != base {
      let l = ledges[base]
      let dir: CGFloat = goalX >= x ? 1 : -1
      let edge = base == 0 ? min(width - 42, max(42, goalX - dir * 120)) : (dir < 0 ? l.a + 28 : l.b - 28)
      if abs(edge - x) < 56 || abs(goalX - x) < 130 || base != 0 {
        if vx * dir < -180 { brake(); return }
        if base != 0 && goalK != 0 && abs(goalX - x) > width * 0.62 {
          jump(to: x + dir * abs(goalX - x) * 0.5, ledge: 0)
        } else {
          jump(to: goalX, ledge: goalK)
        }
        return
      }
      goalX = edge
    }

    let dx = goalX - x
    let dist = abs(dx)
    let dir: CGFloat = dx >= 0 ? 1 : -1
    let stop: CGFloat = called ? 12 : 24
    if abs(vx) > 200 && (dir * vx < 0 || (dist - stop) <= abs(vx) * 0.1) {
      brake()
      return
    }
    let maxSpeed: CGFloat = width < 520 ? 345 : 440
    let desired: CGFloat = dist > stop ? dir * min(maxSpeed, sqrt(2 * 1600 * (dist - stop))) : 0
    vx += min(1850 * fdt, max(-1850 * fdt, desired - vx))
    if abs(vx) > 28 { face = vx >= 0 ? 1 : -1 }
    let (lo, hi) = bounds(base)
    x = min(hi, max(lo, x + vx * fdt))

    if called && dist < 18 {
      callUntil = 0
      nextActTime = time + 0.35
      say(theme.caughtLine, duration: 0.9)
    }
  }

  /// Selects the official 24-frame atlas index (`0..3 idle`, `4..11 walk`, `12..15 shy`, `16..23 roll`).
  func currentFrameIndex(frameCount: Int) -> Int {
    guard frameCount >= 16 else { return 0 }
    if let j = jumpState {
      let u = j.age / max(0.01, j.t)
      return u < 0.12 ? 16 : u < 0.45 ? 6 : u < 0.78 ? 10 : 16
    }
    if coilState != nil || (settle > 0 && time - landTime < 0.1) { return 16 }
    if let t0 = tumbleStart, time - t0 < 0.96, frameCount >= 24 {
      let t = time - t0
      let stops = [0.11, 0.22, 0.335, 0.455, 0.575, 0.7, 0.83, 0.96]
      let idx = stops.firstIndex(where: { t < $0 }) ?? 7
      return 16 + idx
    }
    let reactAge = time - reactTime
    if reactAge >= 0 && reactAge < 1.1 {
      return reactAge < 0.22 ? 12 : reactAge < 0.48 ? 13 : reactAge < 0.9 ? 14 : 15
    }
    if moving || running {
      let idx = Int(stridePhase * 8) % 8
      return 4 + idx
    }
    let beat = time.truncatingRemainder(dividingBy: 3.7)
    return calm ? 0 : (beat < 1.4 ? 0 : beat < 2.5 ? 1 : beat < 2.6 ? 2 : 3)
  }
}
