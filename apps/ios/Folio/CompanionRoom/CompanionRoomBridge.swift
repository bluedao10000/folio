import Foundation
import UIKit
import WebKit

/// Strictly allowlisted bridge message contract between the offline room bundle and native iOS host.
enum CompanionRoomIncomingMessage: Equatable, Sendable {
  case ready
  case commit(opId: String, baseRevision: Int, reason: String, snapshotData: Data)
  case close
  case requestReset
  case log(message: String)

  static let allowedTypes: Set<String> = ["ready", "commit", "close", "requestReset", "log"]
  static let maxPayloadBytes = 256 * 1024

  static func parse(_ body: Any) -> CompanionRoomIncomingMessage? {
    guard let dict = body as? [String: Any],
          let type = dict["type"] as? String,
          allowedTypes.contains(type) else {
      return nil
    }
    switch type {
    case "ready":
      return .ready
    case "close":
      return .close
    case "requestReset":
      return .requestReset
    case "log":
      let message = (dict["message"] as? String ?? "").prefix(300)
      return .log(message: String(message))
    case "commit":
      guard let opId = dict["opId"] as? String, !opId.isEmpty, opId.count <= 120,
            let baseRevision = dict["baseRevision"] as? Int, baseRevision >= 0,
            let reason = dict["reason"] as? String, !reason.isEmpty,
            let snapshotObj = dict["snapshot"] as? [String: Any],
            JSONSerialization.isValidJSONObject(snapshotObj),
            let data = try? JSONSerialization.data(withJSONObject: snapshotObj),
            data.count <= maxPayloadBytes else {
        return nil
      }
      return .commit(opId: opId, baseRevision: baseRevision, reason: reason, snapshotData: data)
    default:
      return nil
    }
  }
}

@MainActor
final class CompanionRoomBridgeCoordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
  static let handlerName = "folioRoom"

  let assetKey: String
  let characterName: String
  let readerScope: String
  let focusThingId: String?
  let store: CompanionRoomStore
  var reducedMotion: Bool
  var onClose: () -> Void
  var onRequestReset: () -> Void
  var onLoadFailed: () -> Void

  weak var webView: WKWebView?
  private var cachedSpriteDataURL: String?
  private var didInit = false

  init(
    assetKey: String,
    characterName: String,
    readerScope: String,
    focusThingId: String?,
    reducedMotion: Bool,
    store: CompanionRoomStore = .shared,
    onClose: @escaping () -> Void,
    onRequestReset: @escaping () -> Void,
    onLoadFailed: @escaping () -> Void
  ) {
    self.assetKey = assetKey
    self.characterName = characterName
    self.readerScope = readerScope
    self.focusThingId = focusThingId
    self.reducedMotion = reducedMotion
    self.store = store
    self.onClose = onClose
    self.onRequestReset = onRequestReset
    self.onLoadFailed = onLoadFailed
  }

  /// Resolves the offline bundled HTML file inside the app bundle. Never loads remote URLs.
  static func bundledRoomHTMLURL() -> URL? {
    Bundle.main.url(forResource: "apothecary-room", withExtension: "html", subdirectory: "CompanionRoom")
      ?? Bundle.main.url(forResource: "apothecary-room", withExtension: "html")
  }

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    guard message.name == Self.handlerName,
          let parsed = CompanionRoomIncomingMessage.parse(message.body) else {
      return
    }

    switch parsed {
    case .ready:
      Task { await self.handleReady() }
    case .commit(let opId, let baseRevision, _, let snapshotData):
      Task { await self.handleCommit(opId: opId, baseRevision: baseRevision, snapshotData: snapshotData) }
    case .close:
      onClose()
    case .requestReset:
      onRequestReset()
    case .log:
      break
    }
  }

  // Strictly block any remote navigation or external redirects from inside the room WebView.
  func webView(
    _ webView: WKWebView,
    decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
  ) {
    guard let url = navigationAction.request.url else {
      decisionHandler(.cancel)
      return
    }
    if url.isFileURL || url.absoluteString == "about:blank" {
      decisionHandler(.allow)
    } else {
      decisionHandler(.cancel)
    }
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    if !didInit { onLoadFailed() }
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    if !didInit { onLoadFailed() }
  }

  private func handleReady() async {
    didInit = true
    let loaded = await store.loadSnapshotData(readerScope: readerScope, assetKey: assetKey)
    let spriteURL = await loadApprovedSpriteDataURL()

    var payload: [String: Any] = [
      "type": "init",
      "assetKey": assetKey,
      "characterName": characterName,
      "reducedMotion": reducedMotion,
    ]
    if let data = loaded.data, let obj = try? JSONSerialization.jsonObject(with: data) {
      payload["snapshot"] = obj
    }
    if let spriteURL {
      payload["spriteDataUrl"] = spriteURL
    }
    if let focusThingId {
      payload["focusThingId"] = focusThingId
    }
    dispatchToRoom(payload)
  }

  private func handleCommit(opId: String, baseRevision: Int, snapshotData: Data) async {
    let result = await store.commit(
      readerScope: readerScope,
      assetKey: assetKey,
      opId: opId,
      baseRevision: baseRevision,
      snapshotData: snapshotData
    )
    switch result {
    case .accepted(let revision, let acceptedOpId):
      dispatchToRoom(["type": "ack", "opId": acceptedOpId, "revision": revision])
    case .conflict(let latestData, _):
      if let obj = try? JSONSerialization.jsonObject(with: latestData) {
        dispatchToRoom(["type": "conflict", "snapshot": obj])
      }
    case .invalid:
      break
    }
  }

  func performConfirmedReset() async {
    await store.reset(readerScope: readerScope, assetKey: assetKey)
    let spriteURL = await loadApprovedSpriteDataURL()
    var payload: [String: Any] = [
      "type": "init",
      "assetKey": assetKey,
      "characterName": characterName,
      "reducedMotion": reducedMotion,
    ]
    if let spriteURL { payload["spriteDataUrl"] = spriteURL }
    dispatchToRoom(payload)
  }

  func sendLifecycle(_ type: String) {
    dispatchToRoom(["type": type])
  }

  func sendReducedMotion(_ value: Bool) {
    reducedMotion = value
    dispatchToRoom(["type": "setReducedMotion", "value": value])
  }

  private func dispatchToRoom(_ payload: [String: Any]) {
    guard let webView,
          JSONSerialization.isValidJSONObject(payload),
          let data = try? JSONSerialization.data(withJSONObject: payload),
          let json = String(data: data, encoding: .utf8) else {
      return
    }
    webView.evaluateJavaScript("window.__folioRoomReceive && window.__folioRoomReceive(\(json));")
  }

  /// Reuses Folio's approved CompanionStore assets (when fetched) as a data URL for Maomao's sprite.
  /// Never loads unverified or prototype base64 sprites.
  private func loadApprovedSpriteDataURL() async -> String? {
    if let cachedSpriteDataURL { return cachedSpriteDataURL }
    guard let entry = try? await CompanionStore.shared.entry(for: assetKey),
          let assets = try? await CompanionStore.shared.load(entry) else {
      return nil
    }
    // Encode the approved still or stitched atlas grid if frames are available
    let imageToEncode: UIImage
    if assets.frames.count >= 16, let first = assets.frames.first {
      let fw = first.width
      let fh = first.height
      let cols = 8
      let rows = Int(ceil(Double(assets.frames.count) / Double(cols)))
      let size = CGSize(width: fw * cols, height: fh * rows)
      let renderer = UIGraphicsImageRenderer(size: size)
      imageToEncode = renderer.image { ctx in
        for (idx, cg) in assets.frames.enumerated() {
          let col = idx % cols
          let row = idx / cols
          UIImage(cgImage: cg).draw(in: CGRect(x: col * fw, y: row * fh, width: fw, height: fh))
        }
      }
    } else {
      imageToEncode = UIImage(cgImage: assets.still)
    }
    guard let png = imageToEncode.pngData() else { return nil }
    let dataURL = "data:image/png;base64," + png.base64EncodedString()
    cachedSpriteDataURL = dataURL
    return dataURL
  }
}
