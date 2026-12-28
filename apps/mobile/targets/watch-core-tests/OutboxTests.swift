import Foundation
import XCTest

@testable import FairwayWatchCore

final class OutboxTests: XCTestCase {
  private var directory: URL!

  override func setUp() {
    directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  }

  override func tearDown() {
    try? FileManager.default.removeItem(at: directory)
  }

  private var file: URL { directory.appendingPathComponent("outbox.json") }
  private let five = ScoreEntry(strokes: 5, putts: 2, pickedUp: false)

  func testSurvivesARestartUntilThePhoneSavesIt() async throws {
    try await Outbox(file: file).enqueueScore(roundId: "r1", holeIndex: 6, score: five)
    let reopened = Outbox(file: file)
    let pending = await reopened.pending
    XCTAssertEqual(pending.count, 1)
    XCTAssertEqual(pending.first?.score, five)
  }

  func testOutOfReachKeepsEverything() async throws {
    let outbox = Outbox(file: file)
    try await outbox.enqueueScore(roundId: "r1", holeIndex: 6, score: five)
    struct Unreachable: Error {}
    let outcome = await outbox.flush { _ in throw Unreachable() }
    XCTAssertEqual(outcome.remaining, 1)
    let retried = await outbox.flush { _ in .retry }
    XCTAssertEqual(retried.remaining, 1)
  }

  func testSendsOldestFirstAndReportsRejections() async throws {
    let outbox = Outbox(file: file)
    try await outbox.enqueueScore(roundId: "r1", holeIndex: 6, score: five)
    try await outbox.enqueueScore(roundId: "r1", holeIndex: 7, score: five)
    try await outbox.enqueueHole(roundId: "r1", holeIndex: 8)
    let order = Recorder()
    let outcome = await outbox.flush { entry in
      await order.add(entry.holeIndex)
      return entry.holeIndex == 7 ? .rejected : .saved
    }
    let sent = await order.values
    XCTAssertEqual(sent, [6, 7, 8])
    XCTAssertEqual(outcome.saved.map(\.holeIndex), [6, 8])
    XCTAssertEqual(outcome.rejected.map(\.holeIndex), [7])
    XCTAssertEqual(outcome.remaining, 0)
    let reopened = await Outbox(file: file).count
    XCTAssertEqual(reopened, 0)
  }

  func testKeepsTheRevisionOfEachSave() async throws {
    let outbox = Outbox(file: file)
    let first = try await outbox.enqueueScore(roundId: "r1", holeIndex: 6, score: five)
    let second = try await outbox.enqueueScore(roundId: "r1", holeIndex: 7, score: five)
    let outcome = await outbox.flush { entry in
      entry.holeIndex == 6 ? Outbox.Answer(.saved, rev: 1_733_300_000_123) : .saved
    }
    XCTAssertEqual(outcome.saved.map(\.id), [first.id, second.id])
    XCTAssertEqual(outcome.revs, [first.id: 1_733_300_000_123])
  }

  func testALaterScoreForTheSameHoleReplacesTheWaitingOne() async throws {
    let outbox = Outbox(file: file)
    try await outbox.enqueueScore(roundId: "r1", holeIndex: 6, score: five)
    let picked = ScoreEntry(strokes: nil, putts: nil, pickedUp: true)
    try await outbox.enqueueScore(roundId: "r1", holeIndex: 6, score: picked)
    try await outbox.enqueueHole(roundId: "r1", holeIndex: 2)
    try await outbox.enqueueHole(roundId: "r1", holeIndex: 3)
    let pending = await outbox.pending
    XCTAssertEqual(pending.map(\.score), [picked, nil])
    XCTAssertEqual(pending.last?.holeIndex, 3)
  }

  /// APP-2160: a score entered over a waiting one (shown with that one's
  /// own base) takes its base and names it once it was sent: it may be
  /// stored by now, its answer lost.
  func testAScoreEnteredOverAWaitingOneTakesItsBaseAndNamesIt() async throws {
    let outbox = Outbox(file: file)
    let first = try await outbox.enqueueScore(
      roundId: "r1", holeIndex: 6,
      score: ScoreEntry(strokes: 5, putts: nil, pickedUp: false, baseRevision: 2, baseOp: "phone:x"))
    let round = WatchRound(
      id: "r1", course: "", holeIndex: 6, distances: nil,
      holes: Array(
        repeating: WatchHole(label: "1", par: 4, si: 1, strokes: 4, revision: 2, op: "phone:x"),
        count: 9))
    // Sent, its answer lost.
    _ = await outbox.flush { _ in throw URLError(.timedOut) }
    let shown = round.applying(await outbox.pending).holes[6]
    XCTAssertEqual(shown.revision, 3)
    XCTAssertEqual(shown.op, "phone:watch-\(first.id)")
    var draft = ScoreDraft(hole: shown)
    draft.step(1)
    let second = try await outbox.enqueueScore(roundId: "r1", holeIndex: 6, score: draft.entry)
    XCTAssertEqual(second.score?.baseRevision, 2)
    XCTAssertEqual(second.score?.baseOp, "phone:x")
    XCTAssertEqual(second.score?.replaces, [first.id])
    XCTAssertEqual(second.message["replaces"] as? [String], [first.id])
    // Out of reach: replacements never sent are never named, so many keep
    // the first in the chain.
    var last = second
    for strokes in 1...15 {
      last = try await outbox.enqueueScore(
        roundId: "r1", holeIndex: 6,
        score: ScoreEntry(
          strokes: strokes, putts: nil, pickedUp: false, baseRevision: 3,
          baseOp: RoundOverlay.op(last.id)))
    }
    XCTAssertEqual(last.score?.baseRevision, 2)
    XCTAssertEqual(last.score?.baseOp, "phone:x")
    XCTAssertEqual(last.score?.replaces, [first.id])
    let pending = await outbox.pending
    XCTAssertEqual(pending.map(\.id), [last.id])
  }

  /// A score shown from a saved entry not yet back from the phone carries
  /// that entry's write; one shown from an entry with no base carries none.
  func testAShownScoreCarriesItsOwnEntrysWrite() {
    let round = WatchRound(
      id: "r1", course: "", holeIndex: 0, distances: nil,
      holes: [
        WatchHole(label: "1", par: 4, si: 1, strokes: 7, revision: 5, op: "phone:y"),
        WatchHole(label: "2", par: 4, si: 2, strokes: 7, revision: 5, op: "phone:y"),
      ])
    let shown = round.applying([
      Outbox.Entry(
        id: "c", kind: .score, roundId: "r1", holeIndex: 0,
        score: ScoreEntry(strokes: 5, putts: nil, pickedUp: false, baseRevision: 1, baseOp: "phone:z"),
        enteredAt: Date()),
      Outbox.Entry(id: "d", kind: .score, roundId: "r1", holeIndex: 1, score: five, enteredAt: Date()),
    ])
    XCTAssertEqual(shown.holes[0].strokes, 5)
    XCTAssertEqual(shown.holes[0].revision, 2)
    XCTAssertEqual(shown.holes[0].op, "phone:watch-c")
    XCTAssertNil(shown.holes[1].revision)
    XCTAssertNil(ScoreDraft(hole: shown.holes[1]).entry.baseRevision)
  }

  func testMessageAsThePhoneReadsIt() throws {
    let entry = Outbox.Entry(
      id: "e1", kind: .score, roundId: "r1", holeIndex: 6, score: five,
      enteredAt: Date(timeIntervalSince1970: 10))
    let message = entry.message
    XCTAssertEqual(message["kind"] as? String, "score")
    XCTAssertEqual(message["roundId"] as? String, "r1")
    XCTAssertEqual(message["holeIndex"] as? Int, 6)
    XCTAssertEqual(message["strokes"] as? Int, 5)
    XCTAssertEqual(message["putts"] as? Int, 2)
    XCTAssertNil(message["pickedUp"])
    let picked = Outbox.Entry(
      id: "e2", kind: .score, roundId: "r1", holeIndex: 6,
      score: ScoreEntry(strokes: nil, putts: nil, pickedUp: true), enteredAt: Date())
    XCTAssertEqual(picked.message["pickedUp"] as? Bool, true)
    XCTAssertNil(picked.message["strokes"])
    // An entry kept from an older build has no base: the phone saves it as before.
    XCTAssertNil(message["baseRevision"])
    XCTAssertNil(message["baseOp"])
  }

  /// APP-2160: the row the score was entered over goes with it.
  func testMessageCarriesTheBaseRow() {
    let based = Outbox.Entry(
      id: "e3", kind: .score, roundId: "r1", holeIndex: 2,
      score: ScoreEntry(strokes: 4, putts: nil, pickedUp: false, baseRevision: 2, baseOp: "phone:x"),
      enteredAt: Date())
    XCTAssertEqual(based.message["baseRevision"] as? Int, 2)
    XCTAssertEqual(based.message["baseOp"] as? String, "phone:x")
    let fresh = Outbox.Entry(
      id: "e4", kind: .score, roundId: "r1", holeIndex: 3,
      score: ScoreEntry(strokes: 4, putts: nil, pickedUp: false, baseRevision: 0), enteredAt: Date())
    XCTAssertEqual(fresh.message["baseRevision"] as? Int, 0)
    XCTAssertNil(fresh.message["baseOp"])
  }

  /// An outbox written by an older build, without a base, still loads.
  func testOlderOutboxFileStillLoads() async throws {
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let old = """
      [{"id":"e1","kind":"score","roundId":"r1","holeIndex":0,\
      "score":{"strokes":5,"putts":2,"pickedUp":false},"enteredAt":0}]
      """
    try Data(old.utf8).write(to: file)
    let pending = await Outbox(file: file).pending
    XCTAssertEqual(pending.first?.score, ScoreEntry(strokes: 5, putts: 2, pickedUp: false))
  }

  func testWaitingScoresShowOnTheRound() {
    let round = WatchRound(
      id: "r1", course: "", holeIndex: 0,
      distances: Distances(front: 1, center: 2, back: 3, at: Date()),
      holes: [WatchHole(label: "1", par: 4, si: 1), WatchHole(label: "2", par: 3, si: 2, putts: 1)])
    let entries = [
      Outbox.Entry(id: "a", kind: .score, roundId: "r1", holeIndex: 0, score: five, enteredAt: Date()),
      Outbox.Entry(
        id: "b", kind: .score, roundId: "r1", holeIndex: 1,
        score: ScoreEntry(strokes: 3, putts: nil, pickedUp: false), enteredAt: Date()),
      Outbox.Entry(id: "c", kind: .hole, roundId: "r1", holeIndex: 1, score: nil, enteredAt: Date()),
      Outbox.Entry(id: "d", kind: .score, roundId: "r2", holeIndex: 0, score: nil, enteredAt: Date()),
    ]
    let shown = round.applying(entries)
    XCTAssertEqual(shown.holes[0].strokes, 5)
    XCTAssertEqual(shown.holes[1].strokes, 3)
    XCTAssertEqual(shown.holes[1].putts, 1)
    XCTAssertEqual(shown.holeIndex, 1)
    XCTAssertNil(shown.distances)
  }

  func testComplicationSnapshot() {
    let round = WatchRound(
      id: "r1", course: "", holeIndex: 1,
      distances: Distances(front: 128, center: 142, back: 156, at: Date()),
      holes: [
        WatchHole(label: "1", par: 4, si: 1, strokes: 7), WatchHole(label: "2", par: 4, si: 2),
      ])
    let snapshot = ComplicationSnapshot(round: round)
    XCTAssertEqual(snapshot.hole, "2")
    XCTAssertEqual(snapshot.score, "+3")
    XCTAssertEqual(snapshot.center, 142)
    XCTAssertEqual(snapshot.played, 1)
    XCTAssertEqual(ComplicationSnapshot(round: nil), .none)
  }
}

private actor PhoneBox {
  var state: PhoneState?
  init(_ state: PhoneState?) { self.state = state }
  func set(_ state: PhoneState?) { self.state = state }
}

private actor Recorder {
  var values: [Int] = []
  func add(_ value: Int) { values.append(value) }
}

final class OutboxSendingTests: XCTestCase {
  private let round = WatchRound(
    id: "r1", course: "Test", holeIndex: 0, holes: [WatchHole(label: "1", par: 4, si: 1)])

  func testNoRoundOnThePhoneSendsNothingAndSchedulesNoResend() {
    XCTAssertFalse(Outbox.sends(phone: PhoneState.none))
    XCTAssertFalse(Outbox.resends(remaining: 3, phone: PhoneState.none))
  }

  func testARoundContextSendsWhatWaited() {
    XCTAssertTrue(Outbox.sends(phone: .playing(round)))
    XCTAssertTrue(Outbox.resends(remaining: 1, phone: .playing(round)))
    // A finished round answers its entries "rejected": the watch shows why.
    XCTAssertTrue(Outbox.sends(phone: .finished(round)))
  }

  func testBeforeTheFirstContextEntriesGo() {
    XCTAssertTrue(Outbox.sends(phone: nil))
    XCTAssertTrue(Outbox.resends(remaining: 1, phone: nil))
  }

  func testNothingLeftSchedulesNoResend() {
    XCTAssertFalse(Outbox.resends(remaining: 0, phone: .playing(round)))
  }

  func testAReadinessCheckBeforeEachSendStopsTheRest() async throws {
    let file = FileManager.default.temporaryDirectory
      .appendingPathComponent(UUID().uuidString).appendingPathComponent("outbox.json")
    defer { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
    let outbox = Outbox(file: file)
    for hole in 0..<3 {
      try await outbox.enqueueScore(
        roundId: "r1", holeIndex: hole, score: ScoreEntry(strokes: 4, putts: nil, pickedUp: false))
    }
    // The phone signs out while the first entry is out: its "saved" answer
    // comes back, and the rest wait on disk, unsent.
    let phone = PhoneBox(.playing(round))
    let sent = Recorder()
    let outcome = await outbox.flush(when: { Outbox.sends(phone: await phone.state) }) { entry in
      await sent.add(entry.holeIndex)
      await phone.set(PhoneState.none)
      return .saved
    }
    let order = await sent.values
    XCTAssertEqual(order, [0])
    XCTAssertEqual(outcome.saved.map(\.holeIndex), [0])
    XCTAssertEqual(outcome.remaining, 2)
    let now = await phone.state
    XCTAssertFalse(Outbox.resends(remaining: outcome.remaining, phone: now))
    let reopened = await Outbox(file: file).count
    XCTAssertEqual(reopened, 2)
  }

  func testEntriesStayOnDiskWhileThePhoneHasNoRound() async throws {
    let file = FileManager.default.temporaryDirectory
      .appendingPathComponent(UUID().uuidString).appendingPathComponent("outbox.json")
    defer { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
    try await Outbox(file: file).enqueueScore(
      roundId: "r1", holeIndex: 0, score: ScoreEntry(strokes: 4, putts: nil, pickedUp: false))
    // Signed out: nothing flushes. The next launch still has the entry.
    XCTAssertFalse(Outbox.sends(phone: PhoneState.none))
    let reopened = await Outbox(file: file).count
    XCTAssertEqual(reopened, 1)
  }
}
