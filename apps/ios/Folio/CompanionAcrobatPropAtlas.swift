import CoreGraphics
import Foundation
import ImageIO

/// Decoded sprite frames for character-themed cel-shaded prop atlases (`.webp` primary, `.png` fallback)
/// and bundled 24-frame character fallback atlases.
final class CompanionAcrobatPropAtlas: @unchecked Sendable {
  static let shared = CompanionAcrobatPropAtlas.atlas(for: "acrobat-props")

  private static let lock = NSLock()
  private nonisolated(unsafe) static var propCache: [String: CompanionAcrobatPropAtlas] = [:]
  private nonisolated(unsafe) static var characterFrameCache: [String: [CGImage]] = [:]

  static func atlas(for baseName: String) -> CompanionAcrobatPropAtlas {
    lock.lock()
    defer { lock.unlock() }
    if let existing = propCache[baseName] { return existing }
    let created = CompanionAcrobatPropAtlas(baseName: baseName)
    propCache[baseName] = created
    return created
  }

  /// Decodes a bundled 24-frame (8x3 grid of 256x256) character atlas WebP/PNG for offline/instant iOS rendering.
  static func bundledCharacterFrames(baseName: String) -> [CGImage] {
    lock.lock()
    if let cached = characterFrameCache[baseName] {
      lock.unlock()
      return cached
    }
    lock.unlock()

    let imgURL = Bundle.main.url(forResource: baseName, withExtension: "webp")
      ?? Bundle.main.url(forResource: baseName, withExtension: "png")
    guard
      let url = imgURL,
      let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let fullImage = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else { return [] }

    let cols = 8
    let rows = 3
    let fw = fullImage.width / cols
    let fh = fullImage.height / rows
    guard fw > 0, fh > 0 else { return [] }

    var decoded: [CGImage] = []
    decoded.reserveCapacity(cols * rows)
    for row in 0..<rows {
      for col in 0..<cols {
        let rect = CGRect(x: col * fw, y: row * fh, width: fw, height: fh)
        if let cg = fullImage.cropping(to: rect) {
          decoded.append(cg)
        }
      }
    }

    lock.lock()
    characterFrameCache[baseName] = decoded
    lock.unlock()
    return decoded
  }

  struct Manifest: Decodable {
    struct RectSpec: Decodable {
      let x: Int
      let y: Int
      let w: Int
      let h: Int
    }
    let width: Int
    let height: Int
    let frames: [String: RectSpec]
  }

  private let frames: [String: CGImage]

  init(baseName: String) {
    let imgURL = Bundle.main.url(forResource: baseName, withExtension: "webp")
      ?? Bundle.main.url(forResource: baseName, withExtension: "png")
    guard
      let jsonURL = Bundle.main.url(forResource: baseName, withExtension: "json"),
      let imageURL = imgURL,
      let jsonData = try? Data(contentsOf: jsonURL),
      let manifest = try? JSONDecoder().decode(Manifest.self, from: jsonData),
      let source = CGImageSourceCreateWithURL(imageURL as CFURL, nil),
      let fullImage = CGImageSourceCreateImageAtIndex(source, 0, nil)
    else {
      self.frames = [:]
      return
    }

    var decoded: [String: CGImage] = [:]
    for (key, rect) in manifest.frames {
      let cropRect = CGRect(x: rect.x, y: rect.y, width: rect.w, height: rect.h)
      if let cropped = fullImage.cropping(to: cropRect) {
        decoded[key] = cropped
      }
    }
    self.frames = decoded
  }

  func image(for key: String) -> CGImage? {
    frames[key]
  }

  var isLoaded: Bool {
    !frames.isEmpty
  }
}
