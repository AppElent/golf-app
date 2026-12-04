import Foundation

/// An entry the phone saved, still shown on the watch until a context read
/// after the save arrives (APP-1200). The context and the "saved" answer come
/// on separate channels, so a context read before the save can land after
/// the answer; dropping the entry then would show the older score for a
/// moment.
///
/// Score values cannot order the two (the phone can change a score and back);
/// the phone's revisions do (`src/features/watch/round/watch-context-rev.ts`).
/// The answer carries the revision taken once the save resolved; a context
/// with a higher one was read after it and shows the save or anything newer.
public struct ConfirmedEntry: Equatable, Sendable {
  public let entry: Outbox.Entry
  /// The phone's revision once it saved the entry; nil from a phone that
  /// sends none.
  public let rev: Double?

  public init(entry: Outbox.Entry, rev: Double?) {
    self.entry = entry
    self.rev = rev
  }

  /// `confirmed` with the entries the phone just saved, oldest first, with
  /// their revisions by entry id, while the phone last said `phone` at
  /// `phoneRev`. A save replaces the earlier ones for the same hole, which it
  /// supersedes. One the phone's context already postdates is not kept: a
  /// lost answer, given again on a resend, can come after that context.
  public static func adding(
    _ saved: [Outbox.Entry], revs: [String: Double], to confirmed: [ConfirmedEntry],
    phone: PhoneState?, phoneRev: Double?
  ) -> [ConfirmedEntry] {
    var result = confirmed
    for entry in saved {
      result.removeAll { $0.entry.sameSlot(as: entry) }
      let added = ConfirmedEntry(entry: entry, rev: revs[entry.id])
      if phone?.round?.id == entry.roundId, added.isRetired(by: phoneRev) { continue }
      result.append(added)
    }
    return result
  }

  /// The confirmed entries still shown once the phone says `state` at `rev`:
  /// an entry stays while the context may have been read before its save,
  /// and goes once the context postdates it, or is another round or none.
  /// What the context shows does not count: a context read before the save
  /// can show the same value as a later phone edit.
  public static func remaining(
    _ confirmed: [ConfirmedEntry], after state: PhoneState?, rev: Double?
  ) -> [ConfirmedEntry] {
    guard let round = state?.round else { return [] }
    return confirmed.filter {
      $0.entry.roundId == round.id && !$0.isRetired(by: rev)
    }
  }

  /// Whether a context at `contextRev` was read after this save. Without
  /// both revisions the order is unknown: the context wins, as before
  /// revisions, so nothing hides the phone's score for good.
  func isRetired(by contextRev: Double?) -> Bool {
    guard let rev, let contextRev else { return true }
    return contextRev > rev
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
