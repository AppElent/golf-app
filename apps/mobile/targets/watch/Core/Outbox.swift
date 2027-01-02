import Foundation

/// What the watch entered and the phone has not saved yet, oldest first
/// (design decision 2: nothing is dropped). Kept on disk, so an entry made
/// with the phone out of reach survives the app closing, and sent when the
/// phone is back. The phone answers each entry; only its answer removes it.
public actor Outbox {
  public struct Entry: Codable, Equatable, Sendable {
    public enum Kind: String, Codable, Sendable { case score, hole }

    public let id: String
    public let kind: Kind
    public let roundId: String
    public let holeIndex: Int
    public let score: ScoreEntry?
    public let enteredAt: Date

    /// The WatchConnectivity message (`readWatchEntry` on the phone).
    public var message: [String: Any] {
      var message: [String: Any] = [
        "kind": kind.rawValue, "id": id, "roundId": roundId, "holeIndex": holeIndex,
        "enteredAt": enteredAt.timeIntervalSince1970 * 1000,
      ]
      if let score {
        if score.pickedUp {
          message["pickedUp"] = true
        } else {
          if let strokes = score.strokes { message["strokes"] = strokes }
          if let putts = score.putts { message["putts"] = putts }
        }
        // The tee club travels with its score (APP-2346), as the phone's
        // sheet saves it: the name, its bag club, whether it was chosen.
        if let club = score.teeClub {
          message["teeClub"] = club.name
          if let clubId = club.clubId { message["teeClubId"] = clubId }
          if !club.chosen { message["teeClubDefault"] = true }
        }
      }
      return message
    }
  }

  /// How the phone answered one entry.
  public enum Reply: String, Sendable {
    /// Saved to the round.
    case saved
    /// The round on the phone was finished or deleted: shown as an error.
    case rejected
    /// The phone could not save it now: it stays.
    case retry
  }

  /// The phone's answer to one entry: `rev` comes with `saved`, the phone's
  /// context revision once the save resolved (`ConfirmedEntry`).
  public struct Answer: Equatable, Sendable {
    public var reply: Reply
    public var rev: Double?

    public init(_ reply: Reply, rev: Double? = nil) {
      self.reply = reply
      self.rev = rev
    }

    public static let saved = Answer(.saved)
    public static let rejected = Answer(.rejected)
    public static let retry = Answer(.retry)
  }

  public struct Outcome: Equatable, Sendable {
    public var saved: [Entry] = []
    /// The revision of each saved entry the phone sent one with, by id.
    public var revs: [String: Double] = [:]
    public var rejected: [Entry] = []
    /// Still waiting.
    public var remaining = 0
  }

  private let file: URL
  private let now: @Sendable () -> Date
  private var entries: [Entry]
  private var flushing = false
  /// The entry out with the phone now, if any.
  private var inFlight: String?

  public init(file: URL, now: @escaping @Sendable () -> Date = { Date() }) {
    self.file = file
    self.now = now
    // An unreadable file is a lost outbox, not a broken app.
    entries = LocalFile.read(file).flatMap { try? JSONDecoder().decode([Entry].self, from: $0) } ?? []
  }

  /// Queues a score. A score still waiting for the same hole is replaced:
  /// only the last one entered matters.
  @discardableResult
  public func enqueueScore(roundId: String, holeIndex: Int, score: ScoreEntry) throws -> Entry {
    try enqueue(kind: .score, roundId: roundId, holeIndex: holeIndex, score: score)
  }

  /// Queues a move to another hole ("Naar deze hole"); the last one wins.
  @discardableResult
  public func enqueueHole(roundId: String, holeIndex: Int) throws -> Entry {
    try enqueue(kind: .hole, roundId: roundId, holeIndex: holeIndex, score: nil)
  }

  private func enqueue(kind: Entry.Kind, roundId: String, holeIndex: Int, score: ScoreEntry?) throws -> Entry {
    var score = score
    // A correction that leaves the club alone keeps the club of the score it
    // replaces: score and club go together (APP-2346). A starting club already
    // out with the phone is not carried: the phone may have kept its own club,
    // which is the one shown.
    if var corrected = score, corrected.teeClub == nil,
      let replacedEntry = entries.last(where: {
        $0.kind == .score && $0.roundId == roundId && $0.holeIndex == holeIndex
      }), let replaced = replacedEntry.score, let club = replaced.teeClub,
      !(replaced.startingClub && replacedEntry.id == inFlight)
    {
      corrected.teeClub = club
      corrected.startingClub = replaced.startingClub
      score = corrected
    }
    let entry = Entry(
      id: UUID().uuidString, kind: kind, roundId: roundId, holeIndex: holeIndex, score: score,
      enteredAt: now())
    entries.removeAll {
      $0.kind == kind && $0.roundId == roundId && (kind == .hole || $0.holeIndex == holeIndex)
    }
    entries.append(entry)
    try save()
    return entry
  }

  public var pending: [Entry] { entries }
  public var count: Int { entries.count }

  /// Sends what waits, oldest first, until the outbox is empty, the phone
  /// asks to retry, `send` throws (the phone is out of reach), or `ready`
  /// says no. `ready` is asked before each send: the phone can lose its round
  /// (sign-out) while one is out, and what is left then waits on disk.
  public func flush(
    when ready: @Sendable () async -> Bool = { true },
    _ send: @Sendable (Entry) async throws -> Answer
  ) async -> Outcome {
    var outcome = Outcome()
    guard !flushing else {
      outcome.remaining = entries.count
      return outcome
    }
    flushing = true
    defer { flushing = false }
    var sent = Set<String>()
    while let entry = entries.first(where: { !sent.contains($0.id) }) {
      guard await ready() else { break }
      sent.insert(entry.id)
      let answer: Answer
      do {
        inFlight = entry.id
        answer = try await send(entry)
        inFlight = nil
      } catch {
        inFlight = nil
        break
      }
      if answer.reply == .retry { break }
      // Replaced or removed while it was out: only this one goes.
      entries.removeAll { $0.id == entry.id }
      try? save()
      if answer.reply == .saved {
        outcome.saved.append(entry)
        outcome.revs[entry.id] = answer.rev
      } else {
        outcome.rejected.append(entry)
      }
    }
    outcome.remaining = entries.count
    return outcome
  }

  private func save() throws {
    try LocalFile.write(JSONEncoder().encode(entries), to: file)
  }
}

extension Outbox {
  /// Whether the watch sends its outbox while the phone says `phone`
  /// (APP-1200). With no round on the phone (signed out, or none started)
  /// nothing there can save an entry: entries wait on disk, unsent, and go
  /// when a round's context arrives. Before the phone's first context they go
  /// as soon as it is in reach.
  public static func sends(phone: PhoneState?) -> Bool {
    if case .some(.none) = phone { return false }
    return true
  }

  /// Whether to send again later: entries still wait and the phone has a
  /// round to save them to.
  public static func resends(remaining: Int, phone: PhoneState?) -> Bool {
    remaining > 0 && sends(phone: phone)
  }
}
