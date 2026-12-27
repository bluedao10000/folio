import CryptoKit
import Foundation

enum CompanionRoomEligibility {
  static let supportedAssetKeys: Set<String> = [
    "apothecary-diaries-s3-2026/maomao",
  ]

  static func isSupported(_ assetKey: String?) -> Bool {
    guard let assetKey else { return false }
    return supportedAssetKeys.contains(assetKey)
  }
}

struct CompanionRoomGlimpse: Equatable, Sendable {
  let assetKey: String
  let revision: Int
  let thingCount: Int
  let featuredInstanceId: String
  let featuredKind: String
  let featuredLabel: String
  let lit: Bool
}

enum CompanionRoomCommitResult: Equatable, Sendable {
  case accepted(revision: Int, opId: String)
  case conflict(latestData: Data, revision: Int)
  case invalid(reason: String)
}

/// Single-writer atomic local persistence for per-(readerScope, assetKey) co-living rooms.
/// Preserves corrupted files as backups before regenerating a fresh room, enforces revision
/// monotonicity and opId idempotency, and isolates reset strictly to the room file.
actor CompanionRoomStore {
  static let shared = CompanionRoomStore()

  private let rootURL: URL
  private let fileManager: FileManager
  private static let maxSnapshotBytes = 256 * 1024

  init(directory: URL? = nil, fileManager: FileManager = .default) {
    self.fileManager = fileManager
    if let directory {
      self.rootURL = directory
    } else {
      let base = fileManager.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
        ?? fileManager.temporaryDirectory
      self.rootURL = base.appendingPathComponent("FolioCompanionRooms", isDirectory: true)
    }
  }

  private func ensureDirectory() throws {
    if !fileManager.fileExists(atPath: rootURL.path) {
      try fileManager.createDirectory(at: rootURL, withIntermediateDirectories: true)
    }
  }

  nonisolated static func fileName(readerScope: String, assetKey: String) -> String {
    let normalizedScope = readerScope.trimmingCharacters(in: .whitespacesAndNewlines)
    let raw = (normalizedScope.isEmpty ? "guest:local" : normalizedScope) + "::" + assetKey
    let digest = SHA256.hash(data: Data(raw.utf8)).map { String(format: "%02x", $0) }.joined()
    return "room-\(digest).json"
  }

  private func fileURL(readerScope: String, assetKey: String) -> URL {
    rootURL.appendingPathComponent(Self.fileName(readerScope: readerScope, assetKey: assetKey), isDirectory: false)
  }

  /// Validates the structural header and bounds of a room snapshot JSON object.
  nonisolated static func inspectSnapshot(_ data: Data, expectedAssetKey: String) -> (revision: Int, lastOpId: String, glimpse: CompanionRoomGlimpse?)? {
    guard data.count <= maxSnapshotBytes,
          let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let schemaVersion = obj["schemaVersion"] as? Int, schemaVersion == 1,
          let assetKey = obj["assetKey"] as? String, assetKey == expectedAssetKey,
          let revision = obj["revision"] as? Int, revision >= 1,
          let things = obj["things"] as? [[String: Any]] else {
      return nil
    }
    let lastOpId = obj["lastOpId"] as? String ?? ""
    var seenIds = Set<String>()
    var seenCraftIds = Set<String>()
    var validThings: [[String: Any]] = []
    for item in things {
      guard let instanceId = item["instanceId"] as? String, !instanceId.isEmpty,
            let kind = item["kind"] as? String, ["lamp", "doll", "windmill"].contains(kind) else {
        continue
      }
      let craftId = (item["craftId"] as? String) ?? "legacy:\(instanceId)"
      guard seenIds.insert(instanceId).inserted, seenCraftIds.insert(craftId).inserted else { continue }
      validThings.append(item)
    }
    guard !validThings.isEmpty else { return nil }

    let featured = validThings.sorted { lhs, rhs in
      let lhsCrafted = ((lhs["craftId"] as? String) ?? "").hasPrefix("starter:") ? 0 : 1
      let rhsCrafted = ((rhs["craftId"] as? String) ?? "").hasPrefix("starter:") ? 0 : 1
      if lhsCrafted != rhsCrafted { return lhsCrafted > rhsCrafted }
      let lt = (lhs["updatedAt"] as? Double) ?? 0
      let rt = (rhs["updatedAt"] as? Double) ?? 0
      return lt > rt
    }.first

    let glimpse: CompanionRoomGlimpse? = featured.flatMap { item in
      guard let id = item["instanceId"] as? String, let kind = item["kind"] as? String else { return nil }
      let wings = (item["wings"] as? Bool) ?? false
      let crooked = (item["crooked"] as? Bool) ?? false
      let lit = (item["lit"] as? Bool) ?? false
      let trim = item["trim"] as? String
      let label = Self.describeThing(kind: kind, trim: trim, crooked: crooked, wings: wings, lit: lit)
      return CompanionRoomGlimpse(
        assetKey: expectedAssetKey,
        revision: revision,
        thingCount: validThings.count,
        featuredInstanceId: id,
        featuredKind: kind,
        featuredLabel: label,
        lit: lit
      )
    }
    return (revision, lastOpId, glimpse)
  }

  nonisolated private static func thingKindLabel(_ kind: String) -> String {
    switch kind {
    case "lamp": "萤灯"
    case "doll": "草偶"
    default: "纸风车"
    }
  }

  nonisolated private static func describeThing(kind: String, trim: String?, crooked: Bool, wings: Bool, lit: Bool) -> String {
    var parts: [String] = []
    if wings { parts.append("绣蝶") }
    if crooked { parts.append("微歪的") }
    if kind == "lamp" && lit { parts.append("亮着的") }
    let trimNote = trim.map { "·配" + thingKindLabel($0) } ?? ""
    return parts.joined() + thingKindLabel(kind) + trimNote
  }

  /// Loads raw JSON snapshot data if stored and valid; backs up corrupted files cleanly before returning nil.
  func loadSnapshotData(readerScope: String, assetKey: String) -> (data: Data?, recoveredFromCorruption: Bool) {
    let url = fileURL(readerScope: readerScope, assetKey: assetKey)
    guard fileManager.fileExists(atPath: url.path) else { return (nil, false) }
    guard let data = try? Data(contentsOf: url),
          Self.inspectSnapshot(data, expectedAssetKey: assetKey) != nil else {
      // Preserve corrupted file instead of overwriting it silently
      let backup = rootURL.appendingPathComponent(
        url.deletingPathExtension().lastPathComponent + ".corrupt.\(Int(Date().timeIntervalSince1970)).json"
      )
      try? fileManager.moveItem(at: url, to: backup)
      return (nil, true)
    }
    return (data, false)
  }

  func commit(readerScope: String, assetKey: String, opId: String, baseRevision: Int, snapshotData: Data) -> CompanionRoomCommitResult {
    guard !opId.isEmpty, opId.count <= 120 else {
      return .invalid(reason: "invalid_op_id")
    }
    guard let incoming = Self.inspectSnapshot(snapshotData, expectedAssetKey: assetKey) else {
      return .invalid(reason: "invalid_snapshot")
    }

    let url = fileURL(readerScope: readerScope, assetKey: assetKey)
    if let existingData = try? Data(contentsOf: url),
       let existing = Self.inspectSnapshot(existingData, expectedAssetKey: assetKey) {
      if !existing.lastOpId.isEmpty && existing.lastOpId == opId {
        return .accepted(revision: existing.revision, opId: opId)
      }
      if existing.revision > baseRevision {
        return .conflict(latestData: existingData, revision: existing.revision)
      }
    }

    do {
      try ensureDirectory()
      try snapshotData.write(to: url, options: .atomic)
      return .accepted(revision: incoming.revision, opId: opId)
    } catch {
      return .invalid(reason: "write_failed")
    }
  }

  func reset(readerScope: String, assetKey: String) {
    let url = fileURL(readerScope: readerScope, assetKey: assetKey)
    try? fileManager.removeItem(at: url)
  }

  func readGlimpse(readerScope: String, assetKey: String) -> CompanionRoomGlimpse? {
    let url = fileURL(readerScope: readerScope, assetKey: assetKey)
    guard let data = try? Data(contentsOf: url),
          let parsed = Self.inspectSnapshot(data, expectedAssetKey: assetKey) else {
      return nil
    }
    return parsed.glimpse
  }
}
