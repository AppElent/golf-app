import Foundation

/// Whether a context is worth a complication transfer (APP-1202). A transfer
/// wakes the watch app in the background, so the watch face follows the round
/// while that app is closed, but the system allows only a limited number a day.
enum ComplicationTransfer {
  /// What a transfer is spent on: the round and its state, the hole, and the
  /// owner's score. Distances, putts and the standing are left out.
  static func key(_ context: [String: Any]) -> String {
    let state = context["state"] as? String ?? "none"
    guard let round = context["round"] as? [String: Any] else { return state }
    let holes = round["holes"] as? [[String: Any]] ?? []
    var strokes = 0
    var played = 0
    for hole in holes {
      if hole["pickedUp"] as? Bool == true {
        played += 1
      } else if let score = int(hole["strokes"]) {
        strokes += score
        played += 1
      }
    }
    let id = round["id"] as? String ?? ""
    return "\(state)|\(id)|\(int(round["holeIndex"]) ?? 0)|\(strokes)|\(played)"
  }

  /// `last` is the key of the last transfer, not of the last context: a change
  /// made without budget still goes once there is budget again.
  static func shouldSend(key: String, last: String?, enabled: Bool, remaining: Int) -> Bool {
    enabled && remaining > 0 && key != last
  }

  /// The time to stamp on the next context: later than `previous` even when
  /// the phone's clock was set back, because the watch drops older contexts.
  static func stamp(now: Double, after previous: Double?) -> Double {
    guard let previous else { return now }
    return max(now, previous + 0.001)
  }

  /// JavaScript numbers arrive as Int or Double.
  private static func int(_ value: Any?) -> Int? { (value as? NSNumber)?.intValue }
}
