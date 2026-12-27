import SwiftUI
import WebKit

struct CompanionRoomCover: View {
  let assetKey: String
  let characterName: String
  let readerScope: String
  var focusThingId: String? = nil
  var onDismiss: () -> Void

  @Environment(\.scenePhase) private var scenePhase
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var loadFailed = false
  @State private var confirmReset = false
  @State private var coordinator: CompanionRoomBridgeCoordinator?

  var body: some View {
    ZStack {
      Color(red: 18 / 255, green: 34 / 255, blue: 41 / 255).ignoresSafeArea()

      if loadFailed || CompanionRoomBridgeCoordinator.bundledRoomHTMLURL() == nil {
        VStack(spacing: 16) {
          Image(systemName: "lantern.fill")
            .font(.system(size: 36))
            .foregroundStyle(Color(red: 242 / 255, green: 198 / 255, blue: 128 / 255))
          Text("\(characterName)的药房暂时没能打开")
            .font(.headline)
            .foregroundStyle(.white)
          Text("对话内容和草稿都在，可以直接返回继续聊。")
            .font(.subheadline)
            .foregroundStyle(.white.opacity(0.76))
          Button("返回对话") { onDismiss() }
            .buttonStyle(.borderedProminent)
            .tint(Color(red: 212 / 255, green: 150 / 255, blue: 82 / 255))
            .frame(minHeight: 44)
            .accessibilityIdentifier("companion-room-fallback-close")
        }
        .padding(24)
      } else {
        CompanionRoomWebViewRepresentable(
          assetKey: assetKey,
          characterName: characterName,
          readerScope: readerScope,
          focusThingId: focusThingId,
          reducedMotion: reduceMotion,
          onReadyCoordinator: { coordinator = $0 },
          onClose: onDismiss,
          onRequestReset: { confirmReset = true },
          onLoadFailed: { loadFailed = true }
        )
        .ignoresSafeArea()
        .accessibilityIdentifier("companion-room-webview")
      }
    }
    .onChange(of: scenePhase) { _, nextPhase in
      if nextPhase == .active {
        coordinator?.sendLifecycle("resume")
      } else {
        coordinator?.sendLifecycle("pause")
      }
    }
    .onChange(of: reduceMotion) { _, nextValue in
      coordinator?.sendReducedMotion(nextValue)
    }
    .alert("清空这间药房？", isPresented: $confirmReset) {
      Button("留着", role: .cancel) {}
      Button("确认清空", role: .destructive) {
        Task { await coordinator?.performConfirmedReset() }
      }
    } message: {
      Text("会恢复初始摆设并清掉这间屋里的物件与生活痕迹，不会影响你的聊天记录和账号。")
    }
  }
}

private struct CompanionRoomWebViewRepresentable: UIViewRepresentable {
  let assetKey: String
  let characterName: String
  let readerScope: String
  let focusThingId: String?
  let reducedMotion: Bool
  let onReadyCoordinator: @MainActor (CompanionRoomBridgeCoordinator) -> Void
  let onClose: () -> Void
  let onRequestReset: () -> Void
  let onLoadFailed: () -> Void

  func makeCoordinator() -> CompanionRoomBridgeCoordinator {
    CompanionRoomBridgeCoordinator(
      assetKey: assetKey,
      characterName: characterName,
      readerScope: readerScope,
      focusThingId: focusThingId,
      reducedMotion: reducedMotion,
      onClose: onClose,
      onRequestReset: onRequestReset,
      onLoadFailed: onLoadFailed
    )
  }

  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.allowsInlineMediaPlayback = true
    config.userContentController.add(context.coordinator, name: CompanionRoomBridgeCoordinator.handlerName)

    let webView = WKWebView(frame: .zero, configuration: config)
    webView.isOpaque = false
    webView.backgroundColor = UIColor(red: 18 / 255, green: 34 / 255, blue: 41 / 255, alpha: 1)
    webView.scrollView.isScrollEnabled = false
    webView.scrollView.bounces = false
    webView.navigationDelegate = context.coordinator
    context.coordinator.webView = webView
    onReadyCoordinator(context.coordinator)

    if let url = CompanionRoomBridgeCoordinator.bundledRoomHTMLURL() {
      webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    } else {
      onLoadFailed()
    }
    return webView
  }

  func updateUIView(_ uiView: WKWebView, context: Context) {
    // Lifecycle & reducedMotion updates are dispatched via coordinator.
  }

  static func dismantleUIView(_ uiView: WKWebView, coordinator: CompanionRoomBridgeCoordinator) {
    coordinator.sendLifecycle("pause")
    uiView.configuration.userContentController.removeScriptMessageHandler(forName: CompanionRoomBridgeCoordinator.handlerName)
  }
}

/// Safe, lightweight glimpse chip for the person page only (reads summary JSON without booting WebKit).
struct CompanionRoomGlimpseBar: View {
  let assetKey: String
  let readerScope: String
  let characterName: String
  let refreshToken: Int
  let onOpen: (String?) -> Void

  @AppStorage("folio.chat-companion.hidden") private var hidden = false
  @State private var glimpse: CompanionRoomGlimpse?

  var body: some View {
    Group {
      if !hidden, let glimpse {
        Button {
          onOpen(glimpse.featuredInstanceId)
        } label: {
          HStack(spacing: 6) {
            Image(systemName: glimpse.featuredKind == "lamp" ? (glimpse.lit ? "sparkles" : "circle") : "leaf")
              .font(.caption)
              .foregroundStyle(Color(red: 201 / 255, green: 135 / 255, blue: 61 / 255))
            Text("药房近物 · \(glimpse.featuredLabel)")
              .font(.caption.weight(.medium))
              .lineLimit(1)
          }
          .padding(.horizontal, 10)
          .padding(.vertical, 6)
          .background(Color(red: 230 / 255, green: 180 / 255, blue: 109 / 255).opacity(0.16), in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("查看\(characterName)药房里的\(glimpse.featuredLabel)")
        .accessibilityIdentifier("companion-room-glimpse")
      }
    }
    .task(id: "\(readerScope)-\(assetKey)-\(refreshToken)-\(hidden)") {
      guard !hidden, CompanionRoomEligibility.isSupported(assetKey) else {
        glimpse = nil
        return
      }
      glimpse = await CompanionRoomStore.shared.readGlimpse(readerScope: readerScope, assetKey: assetKey)
    }
  }
}
