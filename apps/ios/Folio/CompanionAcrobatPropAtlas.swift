import CoreGraphics
import Foundation
import ImageIO

/// Decoded sprite frames for the Maomao-matched cel-shaded apothecary prop atlas (`acrobat-props.png`).
final class CompanionAcrobatPropAtlas: @unchecked Sendable {
  static let shared = CompanionAcrobatPropAtlas()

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

  private init() {
    guard
      let jsonURL = Bundle.main.url(forResource: "acrobat-props", withExtension: "json"),
      let pngURL = Bundle.main.url(forResource: "acrobat-props", withExtension: "png"),
      let jsonData = try? Data(contentsOf: jsonURL),
      let manifest = try? JSONDecoder().decode(Manifest.self, from: jsonData),
      let source = CGImageSourceCreateWithURL(pngURL as CFURL, nil),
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
