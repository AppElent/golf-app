import Foundation

/// One hole of the round as the phone sends it
/// (`src/features/watch/round/watch-round-context.ts`).
public struct WatchHole: Equatable, Codable, Sendable {
  public var label: String
  public var par: Int
  public var si: Int
  /// The owner's handicap strokes on this hole.
  public var received: Int
  public var strokes: Int?
  public var putts: Int?
  public var pickedUp: Bool
  /// The owner's row on the phone: its revision and the write that made it
  /// (APP-2160). A score entered over it sends them back, so a value stored
  /// since on another device is never overwritten. The revision is 0
  /// without a row; both are nil from an older phone build.
  public var revision: Int?
  public var op: String?

  public init(
    label: String, par: Int, si: Int, received: Int = 0, strokes: Int? = nil, putts: Int? = nil,
    pickedUp: Bool = false, revision: Int? = nil, op: String? = nil
  ) {
    self.label = label
    self.par = par
    self.si = si
    self.received = received
    self.strokes = strokes
    self.putts = putts
    self.pickedUp = pickedUp
    self.revision = revision
    self.op = op
  }

  /// Scored or picked up.
  public var hasResult: Bool { pickedUp || strokes != nil }
}

public struct Distances: Equatable, Codable, Sendable {
  public var front: Int
  public var center: Int
  public var playsLike: Int?
  public var back: Int
  /// When the phone took the fix.
  public var at: Date

  public init(front: Int, center: Int, back: Int, at: Date) {
    self.front = front
    self.center = center
    self.back = back
    self.at = at
  }
}

public struct Standing: Equatable, Codable, Sendable {
  public var title: String
  public var sub: String?
}

public struct WatchRound: Equatable, Codable, Sendable {
  public var id: String
  public var course: String
  public var holeIndex: Int
  public var onTee: Bool
  /// "m" or "yd".
  public var unit: String
  public var stableford: Bool
  public var standing: Standing?
  public var distances: Distances?
  public var holes: [WatchHole]

  public init(
    id: String, course: String, holeIndex: Int, onTee: Bool = false, unit: String = "m",
    stableford: Bool = false, standing: Standing? = nil, distances: Distances? = nil,
    holes: [WatchHole]
  ) {
    self.id = id
    self.course = course
    self.holeIndex = holeIndex
    self.onTee = onTee
    self.unit = unit
    self.stableford = stableford
    self.standing = standing
    self.distances = distances
    self.holes = holes
  }

  public var hole: WatchHole? { holes.indices.contains(holeIndex) ? holes[holeIndex] : nil }
}

/// What the phone last said.
public enum PhoneState: Equatable, Sendable {
  case none
  case playing(WatchRound)
  case finished(WatchRound)

  /// The context versions this watch app reads. A newer phone app sends a
  /// newer one only with a new watch app (both ship in one build).
  public static let supportedVersion = 1

  /// Reads the application context; nil when it is not one this app knows.
  public static func read(_ context: [String: Any]) -> PhoneState? {
    guard let version = int(context["v"]), version <= supportedVersion,
      let state = context["state"] as? String
    else { return nil }
    switch state {
    case "none":
      return PhoneState.none
    case "playing", "finished":
      guard let raw = context["round"] as? [String: Any], let round = readRound(raw) else { return nil }
      return state == "playing" ? .playing(round) : .finished(round)
    default:
      return nil
    }
  }

  /// When the phone read the round in `context` (`watch-context-rev.ts`):
  /// orders it against the phone's "saved" answers. Nil from a phone that
  /// sends none.
  public static func revision(_ context: [String: Any]) -> Double? {
    number(context["rev"])
  }

  /// When the phone sent `context`. The same round comes as application context
  /// and as complication transfer (APP-1202), in any order; the newest counts.
  public static func sentAt(_ context: [String: Any]) -> Double? {
    number(context["sentAt"])
  }

  /// Whether `context` was sent after the one sent at `last`. Without a stamp
  /// the order is unknown and the context counts.
  public static func isNewer(_ context: [String: Any], than last: Double?) -> Bool {
    guard let last, let sentAt = sentAt(context) else { return true }
    return sentAt > last
  }

  static func readRound(_ raw: [String: Any]) -> WatchRound? {
    guard let id = raw["id"] as? String, let holeIndex = int(raw["holeIndex"]),
      let rawHoles = raw["holes"] as? [[String: Any]]
    else { return nil }
    let holes = rawHoles.compactMap(readHole)
    guard holes.count == rawHoles.count, !holes.isEmpty else { return nil }
    var distances: Distances?
    if let d = raw["distances"] as? [String: Any], let front = int(d["front"]),
      let center = int(d["center"]), let back = int(d["back"])
    {
      let at = (d["at"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) } ?? Date()
      distances = Distances(front: front, center: center, back: back, at: at)
      distances?.playsLike = int(d["playsLike"])
    }
    var standing: Standing?
    if let s = raw["standing"] as? [String: Any], let title = s["title"] as? String {
      standing = Standing(title: title, sub: s["sub"] as? String)
    }
    return WatchRound(
      id: id,
      course: raw["course"] as? String ?? "",
      holeIndex: min(max(holeIndex, 0), holes.count - 1),
      onTee: raw["onTee"] as? Bool ?? false,
      unit: raw["unit"] as? String == "yd" ? "yd" : "m",
      stableford: raw["stableford"] as? Bool ?? false,
      standing: standing,
      distances: distances,
      holes: holes)
  }

  static func readHole(_ raw: [String: Any]) -> WatchHole? {
    guard let par = int(raw["par"]) else { return nil }
    return WatchHole(
      label: raw["label"] as? String ?? "",
      par: par,
      si: int(raw["si"]) ?? 0,
      received: int(raw["received"]) ?? 0,
      strokes: int(raw["strokes"]),
      putts: int(raw["putts"]),
      pickedUp: raw["pickedUp"] as? Bool ?? false,
      revision: int(raw["revision"]),
      op: raw["op"] as? String)
  }

  /// A number of any size as a Double: a revision is past `Int` on a 32-bit
  /// watch.
  public static func number(_ value: Any?) -> Double? {
    switch value {
    case let d as Double where d.isFinite: return d
    case let n as NSNumber: return n.doubleValue
    default: return nil
    }
  }

  /// WatchConnectivity hands numbers over as NSNumber: Int or Double.
  static func int(_ value: Any?) -> Int? {
    switch value {
    case let n as Int: return n
    case let d as Double where d.isFinite: return Int(d.rounded())
    case let n as NSNumber: return n.intValue
    default: return nil
    }
  }
}
