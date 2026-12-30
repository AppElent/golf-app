import Foundation

extension WatchRound {
  /// The round with the watch's own entries on top: scores waiting in the
  /// outbox, or saved but not yet back from the phone, show at once.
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
        round.holes[entry.holeIndex].pickedUp = score.pickedUp
        round.holes[entry.holeIndex].strokes = score.pickedUp ? nil : score.strokes
        if score.pickedUp {
          round.holes[entry.holeIndex].putts = nil
        } else if let putts = score.putts {
          round.holes[entry.holeIndex].putts = putts
        }
        // A starting club gives way to a result the phone stored since, and
        // its club, as the phone saves it.
        if let club = score.teeClub, !score.startingClub || !holes[entry.holeIndex].hasResult {
          round.holes[entry.holeIndex].teeClub = club
        }
      }
    }
    return round
  }
}
