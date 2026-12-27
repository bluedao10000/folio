import WebKit
import XCTest
@testable import AnimeApp

final class CompanionRoomStoreTests: XCTestCase {
  private var tempDir: URL!

  override func setUpWithError() throws {
    tempDir = FileManager.default.temporaryDirectory
      .appendingPathComponent("folio-room-tests-\(UUID().uuidString)", isDirectory: true)
    try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
  }

  override func tearDownWithError() throws {
    if let tempDir {
      try? FileManager.default.removeItem(at: tempDir)
    }
  }

  private func makeSnapshotData(
    assetKey: String = "apothecary-diaries-s3-2026/maomao",
    revision: Int = 2,
    lastOpId: String = "op-1",
    things: [[String: Any]]? = nil
  ) throws -> Data {
    let defaultThings: [[String: Any]] = things ?? [
      [
        "instanceId": "lamp-a",
        "kind": "lamp",
        "craftId": "craft-a",
        "lit": true,
        "wings": true,
        "crooked": false,
        "updatedAt": 1000.0,
      ],
      [
        "instanceId": "lamp-b",
        "kind": "lamp",
        "craftId": "craft-b",
        "lit": false,
        "wings": false,
        "crooked": true,
        "updatedAt": 2000.0,
      ],
    ]
    let payload: [String: Any] = [
      "schemaVersion": 1,
      "layoutVersion": 1,
      "rulesVersion": 1,
      "assetKey": assetKey,
      "revision": revision,
      "lastOpId": lastOpId,
      "things": defaultThings,
    ]
    return try JSONSerialization.data(withJSONObject: payload)
  }

  func testCommitPersistIdempotencyConflictAndGlimpse() async throws {
    let store = CompanionRoomStore(directory: tempDir)
    let scope = "folio.chat.user-1/"
    let key = "apothecary-diaries-s3-2026/maomao"

    let firstData = try makeSnapshotData(revision: 2, lastOpId: "op-1")
    let res1 = await store.commit(readerScope: scope, assetKey: key, opId: "op-1", baseRevision: 1, snapshotData: firstData)
    XCTAssertEqual(res1, .accepted(revision: 2, opId: "op-1"))

    // Duplicate opId is idempotent and does not raise a conflict
    let dupRes = await store.commit(readerScope: scope, assetKey: key, opId: "op-1", baseRevision: 1, snapshotData: firstData)
    XCTAssertEqual(dupRes, .accepted(revision: 2, opId: "op-1"))

    // Stale baseRevision with a new opId triggers conflict returning latest stored snapshot
    let staleData = try makeSnapshotData(revision: 3, lastOpId: "op-stale")
    let conflict = await store.commit(readerScope: scope, assetKey: key, opId: "op-stale", baseRevision: 1, snapshotData: staleData)
    if case .conflict(let latestData, let latestRev) = conflict {
      XCTAssertEqual(latestRev, 2)
      XCTAssertEqual(latestData, firstData)
    } else {
      XCTFail("Expected conflict, got \(conflict)")
    }

    // Glimpse picks the latest updated crafted item (lamp-b, crooked) without losing lamp-a
    let glimpse = await store.readGlimpse(readerScope: scope, assetKey: key)
    XCTAssertEqual(glimpse?.thingCount, 2)
    XCTAssertEqual(glimpse?.featuredInstanceId, "lamp-b")
    XCTAssertEqual(glimpse?.featuredLabel, "微歪的萤灯")
  }

  func testCorruptedFileIsBackedUpBeforeCleanRecovery() async throws {
    let store = CompanionRoomStore(directory: tempDir)
    let scope = "folio.chat.user-corrupt/"
    let key = "apothecary-diaries-s3-2026/maomao"
    let url = tempDir.appendingPathComponent(CompanionRoomStore.fileName(readerScope: scope, assetKey: key))
    try Data("{bad json".utf8).write(to: url)

    let loaded = await store.loadSnapshotData(readerScope: scope, assetKey: key)
    XCTAssertNil(loaded.data)
    XCTAssertTrue(loaded.recoveredFromCorruption)

    let files = try FileManager.default.contentsOfDirectory(atPath: tempDir.path)
    XCTAssertTrue(files.contains(where: { $0.contains(".corrupt.") }), "Original corrupted file should be preserved as backup")
  }

  func testResetIsolatesSingleRoomScope() async throws {
    let store = CompanionRoomStore(directory: tempDir)
    let key = "apothecary-diaries-s3-2026/maomao"
    let data = try makeSnapshotData(revision: 2, lastOpId: "op-1")

    _ = await store.commit(readerScope: "scope-A", assetKey: key, opId: "op-1", baseRevision: 1, snapshotData: data)
    _ = await store.commit(readerScope: "scope-B", assetKey: key, opId: "op-1", baseRevision: 1, snapshotData: data)

    await store.reset(readerScope: "scope-A", assetKey: key)
    let aLoaded = await store.loadSnapshotData(readerScope: "scope-A", assetKey: key)
    let bLoaded = await store.loadSnapshotData(readerScope: "scope-B", assetKey: key)
    XCTAssertNil(aLoaded.data)
    XCTAssertNotNil(bLoaded.data)
  }

  func testBridgeMessageAllowlistAndValidation() {
    XCTAssertEqual(CompanionRoomIncomingMessage.parse(["type": "ready"]), .ready)
    XCTAssertEqual(CompanionRoomIncomingMessage.parse(["type": "close"]), .close)
    XCTAssertEqual(CompanionRoomIncomingMessage.parse(["type": "requestReset"]), .requestReset)
    XCTAssertNil(CompanionRoomIncomingMessage.parse(["type": "evalArbitrary"]))
    XCTAssertNil(CompanionRoomIncomingMessage.parse(["type": "commit", "opId": "", "baseRevision": 1]))
    XCTAssertNil(CompanionRoomIncomingMessage.parse("not-a-dict"))
  }

  func testEligibilityOnlyAllowsConfiguredRoomCharacters() {
    XCTAssertTrue(CompanionRoomEligibility.isSupported("apothecary-diaries-s3-2026/maomao"))
    XCTAssertFalse(CompanionRoomEligibility.isSupported("apothecary-diaries-s3-2026/jinshi"))
    XCTAssertFalse(CompanionRoomEligibility.isSupported(nil))
  }

  @MainActor
  func testBundledOfflineHTMLBootsWKWebViewAndCompletesHandshake() async throws {
    let htmlURL = try XCTUnwrap(
      CompanionRoomBridgeCoordinator.bundledRoomHTMLURL(),
      "apothecary-room.html must be bundled into AnimeApp resources"
    )
    let store = CompanionRoomStore(directory: tempDir)
    let readyExpectation = expectation(description: "WKWebView boots offline room HTML and completes init")

    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    let coordinator = CompanionRoomBridgeCoordinator(
      assetKey: "apothecary-diaries-s3-2026/maomao",
      characterName: "猫猫",
      readerScope: "folio.chat.ios-e2e/",
      focusThingId: nil,
      reducedMotion: true,
      store: store,
      onClose: {},
      onRequestReset: {},
      onLoadFailed: { XCTFail("Offline room HTML failed to load in WKWebView") }
    )
    config.userContentController.add(coordinator, name: CompanionRoomBridgeCoordinator.handlerName)

    let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: config)
    webView.navigationDelegate = coordinator
    coordinator.webView = webView
    webView.loadFileURL(htmlURL, allowingReadAccessTo: htmlURL.deletingLastPathComponent())

    // Wait briefly for offline JS to boot, send `ready`, and receive `init`
    for _ in 0..<40 {
      try await Task.sleep(for: .milliseconds(100))
      if let initialized = try? await webView.evaluateJavaScript("typeof window.__folioRoomReceive === 'function' && document.getElementById('room-canvas').width > 0") as? Bool,
         initialized {
        readyExpectation.fulfill()
        break
      }
    }
    await fulfillment(of: [readyExpectation], timeout: 1.0)
    webView.configuration.userContentController.removeScriptMessageHandler(forName: CompanionRoomBridgeCoordinator.handlerName)
  }

  @MainActor
  func testAcrobatEnginePerformsMultiLedgeParabolicJumpsRollsAndPassthroughHitTest() {
    // Verify Maomao-matched cel-shaded prop atlas is bundled and decodes all 13 prop sprites
    XCTAssertTrue(CompanionAcrobatPropAtlas.shared.isLoaded, "acrobat-props.png & json must be bundled in AnimeApp")
    for key in ["shelf", "curtain", "windmill-stand", "lamp-lit", "lamp-off", "doll", "windmill-blades", "tray-soft", "tray-hard", "seed", "flower", "butterfly-wing", "swallow"] {
      XCTAssertNotNil(CompanionAcrobatPropAtlas.shared.image(for: key), "Missing bundled prop sprite: \(key)")
    }

    let engine = CompanionAcrobatEngine(size: CGSize(width: 390, height: 844), seed: 42)
    XCTAssertEqual(engine.ledges.count, 4, "Should build 4 vertical ledges spanning the chat viewport")

    // Empty chat text region must pass through (hitTest == nil) so scrolling & selection stay unblocked
    XCTAssertNil(engine.hitTest(CGPoint(x: 195, y: 500)), "Empty chat body must return nil hitTest for ScrollView passthrough")
    // Direct tap on Maomao hits .cat
    XCTAssertEqual(engine.hitTest(CGPoint(x: engine.x, y: engine.y - 52)), .cat)

    // Double-tap while grounded triggers weighted tumble roll
    engine.tease()
    engine.step(0.1)
    engine.tease()
    for _ in 0..<45 { engine.step(0.025) }
    XCTAssertGreaterThanOrEqual(engine.rollsCompleted, 1, "Double-tap should trigger tumble roll")

    // Call Maomao up to Top Perch (ledge 3), step physics, and verify true parabolic vertical vault!
    let topLedge = engine.ledges[3]
    engine.callTo(x: (topLedge.a + topLedge.b) * 0.5, ledge: 3)
    for _ in 0..<180 { engine.step(0.025) }
    XCTAssertGreaterThanOrEqual(engine.jumpsCompleted, 1, "Maomao should complete parabolic jump across ledges")
    XCTAssertTrue(engine.visitedLedges.contains(3), "Maomao should reach the upper top perch ledge")
    XCTAssertGreaterThan(engine.maxVisitedY - engine.minVisitedY, 120, "Vertical travel span should exceed 120pt")
  }
}
