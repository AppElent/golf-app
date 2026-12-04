import Foundation

/// An entry the phone saved, still shown on the watch until the phone's
/// context carries it (APP-1200). A context the phone sent before the save
/// can land after the "saved" answer; dropping the entry then would show the
/// older score for a moment.
public struct ConfirmedEntry: Equatable, Sendable {
  public let entry: Outbox.Entry
  /// When the phone answered "saved".
  public let at: Date

  public init(entry: Outbox.Entry, at: Date) {
    self.entry = entry
    self.at = at
  }

  /// How long a saved entry waits for a context that shows it. A context
  /// sent before the save arrives within seconds; one that still differs
  /// after this carries a newer value from the phone (the same hole edited
  /// there), which then wins.
  public static let grace: TimeInterval = 30

  /// The confirmed entries still shown once the phone says `state` at `now`:
  /// an entry goes when the round shows its value, when the round is another
  /// one or gone, or after `grace`.
  public static func remaining(
    _ confirmed: [ConfirmedEntry], after state: PhoneState?, now: Date
  ) -> [ConfirmedEntry] {
    let round: WatchRound
    switch state {
    case .playing(let r), .finished(let r): round = r
    case nil, .some(PhoneState.none): return []
    }
    return confirmed.filter {
      $0.entry.roundId == round.id && now.timeIntervalSince($0.at) < grace && !round.shows($0.entry)
    }
  }
}

extension WatchRound {
  /// Whether the round already carries what the entry set: the hole it moved
  /// to, or the strokes, putts or pick-up it saved.
  public func shows(_ entry: Outbox.Entry) -> Bool {
    switch entry.kind {
    case .hole:
      return holeIndex == entry.holeIndex
    case .score:
      guard holes.indices.contains(entry.holeIndex), let score = entry.score else { return true }
      let hole = holes[entry.holeIndex]
      if score.pickedUp { return hole.pickedUp }
      // Putts the watch left empty are not sent: the phone keeps its own.
      return !hole.pickedUp && hole.strokes == score.strokes
        && (score.putts == nil || hole.putts == score.putts)
    }
  }
}
