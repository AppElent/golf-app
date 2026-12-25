import Foundation

/// What the watch app wrote for the complications: a copy of
/// `targets/watch/Core/ComplicationSnapshot.swift` (the extension cannot link
/// the watch app's code). Keep the keys equal.
struct ComplicationSnapshot: Codable, Equatable {
  var playing: Bool
  var hole: String
  var par: Int
  var score: String
  var front: Int?
  var center: Int?
  var playsLike: Int?
  var back: Int?
  var unit: String
  var played: Int
  var holeCount: Int

  static let none = ComplicationSnapshot(
    playing: false, hole: "", par: 0, score: "", front: nil, center: nil, back: nil, unit: "m",
    played: 0, holeCount: 0)

  static let sample = ComplicationSnapshot(
    playing: true, hole: "7", par: 4, score: "+3", front: 128, center: 142, back: 156, unit: "m",
    played: 6, holeCount: 18)

  /// The App Group the watch app shares (`group.<phone app bundle ID>`).
  static func read() -> ComplicationSnapshot {
    guard let id = Bundle.main.bundleIdentifier, let range = id.range(of: ".watchkitapp"),
      let defaults = UserDefaults(suiteName: "group." + id[..<range.lowerBound]),
      let data = defaults.data(forKey: "complication"),
      let snapshot = try? JSONDecoder().decode(ComplicationSnapshot.self, from: data)
    else { return .none }
    return snapshot
  }
}
