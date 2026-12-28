import Foundation

public enum RoundOverlay {
  /// The `operationId` the server stores for the watch's entry `id`.
  public static func op(_ id: String) -> String { "phone:watch-\(id)" }
}

extension WatchRound {
  /// The round with the watch's own entries on top: scores waiting in the
  /// outbox, or saved but not yet back from the phone, show at once. A
  /// score shown carries its own base (APP-2160): the row its entry makes,
  /// so a score entered over it reads that, never a phone value not shown.
  public func applying(_ entries: [Outbox.Entry]) -> WatchRound {
    var round = self
    for entry in entries where entry.roundId == id && holes.indices.contains(entry.holeIndex) {
      switch entry.kind {
      case .hole:
        // The phone's distances and tee flag are for the hole it shows: keep
        // them once that is the hole moved to, so a move still applied (its
        // context revision not yet past the save) does not blank them.
        guard round.holeIndex != entry.holeIndex else { continue }
        round.holeIndex = entry.holeIndex
        round.onTee = false
        round.distances = nil
      case .score:
        guard let score = entry.score else { continue }
        if let base = score.baseRevision {
          round.holes[entry.holeIndex].revision = base + 1
          round.holes[entry.holeIndex].op = RoundOverlay.op(entry.id)
        } else {
          // An older entry with no base: what it stores is not known.
          round.holes[entry.holeIndex].revision = nil
          round.holes[entry.holeIndex].op = nil
        }
        round.holes[entry.holeIndex].pickedUp = score.pickedUp
        round.holes[entry.holeIndex].strokes = score.pickedUp ? nil : score.strokes
        if score.pickedUp {
          round.holes[entry.holeIndex].putts = nil
        } else if let putts = score.putts {
          round.holes[entry.holeIndex].putts = putts
        }
      }
    }
    return round
  }
}
