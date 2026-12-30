import Foundation
import XCTest

@testable import FairwayWatchCore

/// The tee club on Watch score entry (APP-2346).
final class TeeClubTests: XCTestCase {
  private let driver = TeeClub(name: "Driver", clubId: "c1", chosen: false)
  private let threeWood = BagClub(name: "3w", clubId: "c2")

  private func par(_ par: Int, strokes: Int? = nil, club: TeeClub? = nil) -> WatchHole {
    WatchHole(label: "7", par: par, si: 3, strokes: strokes, teeClub: club)
  }

  func testAnUntouchedFirstEntrySendsTheStartingClub() {
    let draft = ScoreDraft(hole: par(4, club: driver))
    XCTAssertEqual(draft.entry.teeClub, driver)
    XCTAssertTrue(draft.entry.startingClub)
    XCTAssertEqual(draft.entry.strokes, 4)
  }

  func testAMarkedStartingClubGoesAsChosen() {
    let marked = TeeClub(name: "Driver", clubId: "c1", chosen: true)
    let message = entry(ScoreDraft(hole: par(5, club: marked)).entry).message
    XCTAssertEqual(message["teeClub"] as? String, "Driver")
    XCTAssertNil(message["teeClubDefault"])
  }

  func testAPickedClubIsChosen() {
    var draft = ScoreDraft(hole: par(4, club: driver))
    draft.pick(threeWood)
    XCTAssertEqual(draft.entry.teeClub, TeeClub(name: "3w", clubId: "c2", chosen: true))
    XCTAssertFalse(draft.entry.startingClub)
    draft.pickUp()
    XCTAssertEqual(draft.entry.teeClub?.name, "3w")
  }

  func testACorrectionKeepsTheStoredClubUntilPicked() {
    var draft = ScoreDraft(hole: par(4, strokes: 5, club: driver))
    draft.step(1)
    XCTAssertNil(draft.entry.teeClub)
    XCTAssertNil(entry(draft.entry).message["teeClub"])
    draft.pick(threeWood)
    XCTAssertEqual(draft.entry.teeClub?.name, "3w")
    XCTAssertFalse(draft.entry.startingClub)
  }

  func testParThreeAndSixHaveNoClub() {
    for p in [3, 6] {
      var draft = ScoreDraft(hole: par(p, club: driver))
      draft.pick(threeWood)
      XCTAssertNil(draft.teeClub)
      XCTAssertNil(draft.entry.teeClub)
      XCTAssertNil(entry(draft.entry).message["teeClub"])
    }
  }

  func testNoStartingClubSendsNone() {
    let message = entry(ScoreDraft(hole: par(4)).entry).message
    XCTAssertNil(message["teeClub"])
    XCTAssertEqual(message["strokes"] as? Int, 4)
  }

  func testMessageWithAClub() {
    let message = entry(
      ScoreEntry(strokes: 5, putts: 2, pickedUp: false, teeClub: driver, startingClub: true)
    ).message
    XCTAssertEqual(message["strokes"] as? Int, 5)
    XCTAssertEqual(message["teeClub"] as? String, "Driver")
    XCTAssertEqual(message["teeClubId"] as? String, "c1")
    XCTAssertEqual(message["teeClubDefault"] as? Bool, true)
  }

  func testAQueuedClubSurvivesARestartAndOldEntriesStillRead() async throws {
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let score = ScoreEntry(
      strokes: 4, putts: nil, pickedUp: false, teeClub: TeeClub(name: "3w", clubId: "c2", chosen: true))
    try await Outbox(file: file).enqueueScore(roundId: "r1", holeIndex: 0, score: score)
    let pending = await Outbox(file: file).pending
    XCTAssertEqual(pending.first?.score, score)
    // An entry an older watch app queued has no club.
    let old = #"{"strokes":5,"pickedUp":false}"#.data(using: .utf8)!
    let decoded = try JSONDecoder().decode(ScoreEntry.self, from: old)
    XCTAssertEqual(decoded, ScoreEntry(strokes: 5, putts: nil, pickedUp: false))
  }

  func testReadsTheBagAndClubsThePhoneSends() {
    let context: [String: Any] = [
      "v": 1, "state": "playing",
      "round": [
        "id": "r1", "holeIndex": 0,
        "clubs": [["name": "Driver", "id": "c1"], ["name": "3w"], ["id": "x"]],
        "holes": [
          ["label": "1", "par": 4, "si": 1, "teeClub": ["name": "Driver", "id": "c1"]],
          ["label": "2", "par": 4, "si": 2, "strokes": 4, "teeClub": ["name": "3w", "chosen": true]],
          ["label": "3", "par": 3, "si": 3],
        ],
      ],
    ]
    guard case .playing(let r) = PhoneState.read(context) else { return XCTFail("not playing") }
    XCTAssertEqual(r.clubs, [BagClub(name: "Driver", clubId: "c1"), BagClub(name: "3w")])
    XCTAssertEqual(r.holes[0].teeClub, driver)
    XCTAssertEqual(r.holes[1].teeClub, TeeClub(name: "3w", chosen: true))
    XCTAssertNil(r.holes[2].teeClub)
  }

  func testAWaitingClubShowsUnlessThePhoneStoredAResult() {
    let round = WatchRound(
      id: "r1", course: "", holeIndex: 0,
      holes: [par(4, club: driver), par(4, strokes: 5, club: TeeClub(name: "5w", chosen: true))])
    let starting = ScoreEntry(
      strokes: 4, putts: nil, pickedUp: false, teeClub: TeeClub(name: "3w", chosen: false),
      startingClub: true)
    let picked = ScoreEntry(
      strokes: 4, putts: nil, pickedUp: false, teeClub: TeeClub(name: "3w", chosen: true))
    let shown = round.applying([
      Outbox.Entry(id: "a", kind: .score, roundId: "r1", holeIndex: 0, score: starting, enteredAt: Date()),
      Outbox.Entry(id: "b", kind: .score, roundId: "r1", holeIndex: 1, score: starting, enteredAt: Date()),
    ])
    XCTAssertEqual(shown.holes[0].teeClub?.name, "3w")
    XCTAssertEqual(shown.holes[1].teeClub?.name, "5w")
    let picks = round.applying([
      Outbox.Entry(id: "c", kind: .score, roundId: "r1", holeIndex: 1, score: picked, enteredAt: Date())
    ])
    XCTAssertEqual(picks.holes[1].teeClub?.name, "3w")
  }

  func testACorrectionKeepsTheClubOfTheScoreItReplaces() async throws {
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let outbox = Outbox(file: file)
    let round = WatchRound(id: "r1", course: "", holeIndex: 0, holes: [par(4, club: driver)])
    let starting = ScoreDraft(hole: round.holes[0]).entry
    for first in [starting, ScoreEntry(strokes: 4, putts: nil, pickedUp: false, teeClub: TeeClub(name: "3w", chosen: true))] {
      try await outbox.enqueueScore(roundId: "r1", holeIndex: 0, score: first)
      // Reopened over the waiting score: only the strokes change.
      let shown = round.applying(await outbox.pending)
      var draft = ScoreDraft(hole: shown.holes[0])
      draft.step(1)
      XCTAssertNil(draft.entry.teeClub)
      try await outbox.enqueueScore(roundId: "r1", holeIndex: 0, score: draft.entry)
      let reopened = await Outbox(file: file).pending
      XCTAssertEqual(reopened.count, 1)
      XCTAssertEqual(reopened[0].score?.strokes, 5)
      XCTAssertEqual(reopened[0].score?.teeClub, first.teeClub)
      XCTAssertEqual(reopened[0].score?.startingClub, first.startingClub)
    }
    // A club picked in the correction wins.
    var draft = ScoreDraft(hole: round.applying(await outbox.pending).holes[0])
    draft.pick(BagClub(name: "5w"))
    try await outbox.enqueueScore(roundId: "r1", holeIndex: 0, score: draft.entry)
    let picked = await outbox.pending
    XCTAssertEqual(picked.first?.score?.teeClub, TeeClub(name: "5w", chosen: true))
    XCTAssertEqual(picked.first?.score?.startingClub, false)
  }

  func testACorrectionDuringTheSendOfAStartingClubSendsNoClub() async throws {
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    let outbox = Outbox(file: file)
    let starting = ScoreEntry(
      strokes: 4, putts: nil, pickedUp: false, teeClub: TeeClub(name: "Driver", chosen: false),
      startingClub: true)
    try await outbox.enqueueScore(roundId: "r1", holeIndex: 0, score: starting)
    let correction = ScoreEntry(strokes: 5, putts: nil, pickedUp: false)
    // The phone stored 5w meanwhile; the watch shows it and the golfer
    // corrects only the strokes while the first score is still out.
    _ = await outbox.flush { entry in
      guard entry.score == starting else { return .retry }
      try? await outbox.enqueueScore(roundId: "r1", holeIndex: 0, score: correction)
      return .saved
    }
    let pending = await outbox.pending
    XCTAssertEqual(pending.count, 1)
    XCTAssertEqual(pending.first?.score?.strokes, 5)
    XCTAssertNil(pending.first?.score?.teeClub)
  }

  private func entry(_ score: ScoreEntry) -> Outbox.Entry {
    Outbox.Entry(id: "e", kind: .score, roundId: "r1", holeIndex: 0, score: score, enteredAt: Date())
  }
}
