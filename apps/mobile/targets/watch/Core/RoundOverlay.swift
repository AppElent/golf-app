import Foundation

extension WatchRound {
  /// The round with the watch's own entries on top: scores waiting in the
  /// outbox, or saved but not yet back from the phone, show at once.
  public func applying(_ entries: [Outbox.Entry]) -> WatchRound {
    var round = self
    for entry in entries where entry.roundId == id && holes.indices.contains(entry.holeIndex) {
      switch entry.kind {
      case .hole:
        round.holeIndex = entry.holeIndex
        round.onTee = false
        round.distances = nil
      case .score:
        guard let score = entry.score else { continue }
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
