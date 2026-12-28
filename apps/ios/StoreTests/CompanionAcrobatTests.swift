import XCTest
@testable import AnimeApp

final class CompanionAcrobatTests: XCTestCase {
  func testThemeRegistryEnablesMaomaoAndJinshiOnly() {
    XCTAssertTrue(CompanionAcrobatTheme.isSupported("apothecary-diaries-s3-2026/maomao"))
    XCTAssertEqual(CompanionAcrobatTheme.theme(for: "apothecary-diaries-s3-2026/maomao")?.toysLabel, "药房小物")
    XCTAssertTrue(CompanionAcrobatTheme.isSupported("apothecary-diaries-s3-2026/jinshi"))
    XCTAssertEqual(CompanionAcrobatTheme.theme(for: "apothecary-diaries-s3-2026/jinshi")?.toysLabel, "宫廷雅物")
    XCTAssertFalse(CompanionAcrobatTheme.isSupported("apothecary-diaries-s3-2026/gaoshun"))
    XCTAssertFalse(CompanionAcrobatTheme.isSupported(nil))
  }

  func testBundledWebPPropAtlasesAndJinshi24FrameAtlasDecodeCleanly() {
    let requiredKeys = [
      "shelf", "curtain", "windmill-stand",
      "lamp-lit", "lamp-off", "doll", "windmill-blades",
      "tray-soft", "tray-hard",
      "seed", "flower", "butterfly-wing", "swallow",
    ]
    for baseName in ["acrobat-props", "jinshi-props"] {
      let atlas = CompanionAcrobatPropAtlas.atlas(for: baseName)
      XCTAssertTrue(atlas.isLoaded, "\(baseName).webp & json must be bundled in AnimeApp")
      for key in requiredKeys {
        let cg = atlas.image(for: key)
        XCTAssertNotNil(cg, "Missing bundled WebP prop sprite \(baseName)/\(key)")
        XCTAssertGreaterThan(cg?.width ?? 0, 16)
        XCTAssertGreaterThan(cg?.height ?? 0, 16)
      }
    }

    let jinshiFrames = CompanionAcrobatPropAtlas.bundledCharacterFrames(baseName: "jinshi-atlas")
    XCTAssertEqual(jinshiFrames.count, 24, "Bundled jinshi-atlas.webp must decode all 24 frames")
    XCTAssertEqual(jinshiFrames[0].width, 256)
    XCTAssertEqual(jinshiFrames[0].height, 256)
  }

  @MainActor
  func testAcrobatEngineMultiLedgeLeapsRollsPassthroughKeyboardAndJinshiLines() {
    let engine = CompanionAcrobatEngine(size: CGSize(width: 390, height: 844), seed: 42, theme: .jinshi)
    XCTAssertEqual(engine.ledges.count, 4, "Should build 4 vertical ledges spanning the chat viewport")
    XCTAssertTrue(engine.speech.contains("月华珠"), "Jinshi engine should debut with Jinshi's noble voice line")

    // Empty chat text region must pass through (hitTest == nil) so ScrollView & selection stay unblocked
    XCTAssertNil(engine.hitTest(CGPoint(x: 195, y: 500)), "Empty chat body must return nil hitTest for ScrollView passthrough")
    // Direct tap on character hits .cat
    XCTAssertEqual(engine.hitTest(CGPoint(x: engine.x, y: engine.y - 52)), .cat)

    // Dynamic soft-keyboard / composer height tracking moves Ground Ledge 0 & tray right onto composer rim!
    engine.rebuildLedges(size: CGSize(width: 390, height: 844), composerTopY: 460)
    XCTAssertEqual(engine.ledges[0].y, 456, accuracy: 1.0, "Ground ledge must track composerTopY - 4 when soft keyboard rises")
    XCTAssertLessThan(engine.trayY, 456, "Tray must lift above raised soft keyboard")

    // Restore full height & test grounded double-tap weighted tumble roll
    engine.rebuildLedges(size: CGSize(width: 390, height: 844), composerTopY: 770)
    engine.tease()
    engine.step(0.1)
    engine.tease()
    for _ in 0..<45 { engine.step(0.025) }
    XCTAssertGreaterThanOrEqual(engine.rollsCompleted, 1, "Double-tap should trigger weighted tumble roll")

    // Call Jinshi up to Top Perch (ledge 3), step physics, and verify true parabolic vertical vault!
    let topLedge = engine.ledges[3]
    engine.callTo(x: (topLedge.a + topLedge.b) * 0.5, ledge: 3)
    for _ in 0..<180 { engine.step(0.025) }
    XCTAssertGreaterThanOrEqual(engine.jumpsCompleted, 1, "Jinshi should complete parabolic jump across ledges")
    XCTAssertTrue(engine.visitedLedges.contains(3), "Jinshi should reach the upper top perch ledge")
    XCTAssertGreaterThan(engine.maxVisitedY - engine.minVisitedY, 120, "Vertical travel span should exceed 120pt")
  }
}
