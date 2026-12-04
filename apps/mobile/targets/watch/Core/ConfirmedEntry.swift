import Foundation

/// An entry the phone saved, still shown on the watch until the phone's
/// context carries it (APP-1200). A context the phone sent before the save
/// can land after the "saved" answer; dropping the entry then would show the
/// older score for a moment.
///
/// Time says nothing about which value is newer, so an entry goes only on a
/// context that shows it, or shows a value the phone can only have after the
/// save: neither what the phone showed before it nor an earlier save from the
/// watch for the same hole.
public struct ConfirmedEntry: Equatable, Sendable {
  public let entry: Outbox.Entry
  /// The values a context sent before this save can show for its hole (or,
  /// for a move, the current hole): the phone's at the save, and those of
  /// the earlier saves this one replaced.
  let stale: [WatchRound.Slot]
  /// Earlier saves for the same hole this one replaced (a context can carry
  /// one of them before it carries this one).
  let earlier: [Outbox.Entry]

  public init(entry: Outbox.Entry, stale: [WatchRound.Slot] = [], earlier: [Outbox.Entry] = []) {
    self.entry = entry
    self.stale = stale
    self.earlier = earlier
  }

  /// `confirmed` with the entries the phone just saved, oldest first, while
  /// the phone last said `phone`. A save replaces the earlier ones for the
  /// same hole, which it supersedes; one the phone already shows is not kept.
  public static func adding(
    _ saved: [Outbox.Entry], to confirmed: [ConfirmedEntry], phone: PhoneState?
  ) -> [ConfirmedEntry] {
    let round = phone?.round
    var result = confirmed
    for entry in saved {
      let replaced = result.filter { $0.entry.sameSlot(as: entry) }
      result.removeAll { $0.entry.sameSlot(as: entry) }
      if let round, round.id == entry.roundId, round.shows(entry) { continue }
      var stale = replaced.flatMap(\.stale)
      if let round, round.id == entry.roundId { stale.append(round.slot(for: entry)) }
      let earlier = replaced.flatMap { $0.earlier + [$0.entry] }
      result.append(ConfirmedEntry(entry: entry, stale: stale, earlier: earlier))
    }
    return result
  }

  /// The confirmed entries still shown once the phone says `state`: an entry
  /// stays while the round shows a value from before it (a context sent
  /// before the save), and goes when the round shows it or anything newer,
  /// or is another round or gone.
  public static func remaining(_ confirmed: [ConfirmedEntry], after state: PhoneState?)
    -> [ConfirmedEntry]
  {
    guard let round = state?.round else { return [] }
    return confirmed.filter {
      $0.entry.roundId == round.id && !round.shows($0.entry) && $0.isStale(round)
    }
  }

  /// Whether `round` predates this save.
  func isStale(_ round: WatchRound) -> Bool {
    stale.contains(round.slot(for: entry)) || earlier.contains { round.shows($0) }
  }
}

extension PhoneState {
  /// The round the phone plays or just finished.
  public var round: WatchRound? {
    switch self {
    case .playing(let r), .finished(let r): return r
    case .none: return nil
    }
  }
}

extension Outbox.Entry {
  /// Whether both set the same thing: a hole's score, or the current hole.
  func sameSlot(as other: Outbox.Entry) -> Bool {
    kind == other.kind && roundId == other.roundId && (kind == .hole || holeIndex == other.holeIndex)
  }
}

extension WatchRound {
  /// What a round shows for what an entry sets.
  public enum Slot: Equatable, Sendable {
    case currentHole(Int)
    case score(strokes: Int?, putts: Int?, pickedUp: Bool)
    case missing
  }

  func slot(for entry: Outbox.Entry) -> Slot {
    switch entry.kind {
    case .hole:
      return .currentHole(holeIndex)
    case .score:
      guard holes.indices.contains(entry.holeIndex) else { return .missing }
      let hole = holes[entry.holeIndex]
      return .score(strokes: hole.strokes, putts: hole.putts, pickedUp: hole.pickedUp)
    }
  }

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
