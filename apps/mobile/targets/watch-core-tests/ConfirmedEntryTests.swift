import Foundation
import XCTest

@testable import FairwayWatchCore

final class ConfirmedEntryTests: XCTestCase {
  private let savedAt = Date(timeIntervalSince1970: 1000)

  private func round(id: String = "r1", holeIndex: Int = 0, strokes: Int? = nil, putts: Int? = nil)
    -> WatchRound
  {
    WatchRound(
      id: id, course: "Test", holeIndex: holeIndex,
      holes: [
        WatchHole(label: "1", par: 4, si: 1, strokes: strokes, putts: putts),
        WatchHole(label: "2", par: 3, si: 2),
      ])
  }

  private func score(_ strokes: Int?, putts: Int? = nil, pickedUp: Bool = false, roundId: String = "r1")
    -> ConfirmedEntry
  {
    ConfirmedEntry(
      entry: Outbox.Entry(
        id: UUID().uuidString, kind: .score, roundId: roundId, holeIndex: 0,
        score: ScoreEntry(strokes: strokes, putts: putts, pickedUp: pickedUp), enteredAt: savedAt),
      at: savedAt)
  }

  private func move(to holeIndex: Int) -> ConfirmedEntry {
    ConfirmedEntry(
      entry: Outbox.Entry(
        id: UUID().uuidString, kind: .hole, roundId: "r1", holeIndex: holeIndex, score: nil,
        enteredAt: savedAt),
      at: savedAt)
  }

  private func after(_ state: PhoneState?, _ confirmed: [ConfirmedEntry], seconds: TimeInterval = 2)
    -> [ConfirmedEntry]
  {
    ConfirmedEntry.remaining(confirmed, after: state, now: savedAt.addingTimeInterval(seconds))
  }

  func testAContextSentBeforeTheSaveKeepsTheEntry() {
    let saved = [score(5, putts: 2)]
    let stale = PhoneState.playing(round(strokes: nil))
    XCTAssertEqual(after(stale, saved), saved)
    // Shown on top of the stale context: no older score flashes back.
    let shown = round(strokes: nil).applying(saved.map(\.entry))
    XCTAssertEqual(shown.holes[0].strokes, 5)
    XCTAssertEqual(shown.holes[0].putts, 2)
  }

  func testAContextThatShowsTheValueDropsTheEntry() {
    XCTAssertEqual(after(.playing(round(strokes: 5, putts: 2)), [score(5, putts: 2)]), [])
    // Putts the watch left empty: the phone's own putts count as shown.
    XCTAssertEqual(after(.playing(round(strokes: 5, putts: 1)), [score(5)]), [])
    XCTAssertEqual(after(.finished(round(strokes: 5, putts: 2)), [score(5, putts: 2)]), [])
  }

  func testAPickUpIsShownByAPickedUpHole() {
    var picked = round()
    picked.holes[0].pickedUp = true
    XCTAssertEqual(after(.playing(picked), [score(nil, pickedUp: true)]), [])
    let notYet = [score(nil, pickedUp: true)]
    XCTAssertEqual(after(.playing(round(strokes: 4)), notYet), notYet)
  }

  func testAHoleMoveIsShownByTheCurrentHole() {
    let moved = [move(to: 1)]
    XCTAssertEqual(after(.playing(round(holeIndex: 0)), moved), moved)
    XCTAssertEqual(after(.playing(round(holeIndex: 1)), moved), [])
  }

  func testAnotherRoundOrNoRoundDropsTheEntry() {
    let saved = [score(5)]
    XCTAssertEqual(after(.playing(round(id: "r2")), saved), [])
    XCTAssertEqual(after(PhoneState.none, saved), [])
    XCTAssertEqual(after(nil, saved), [])
  }

  func testAfterTheGraceTheContextWins() {
    // The phone changed the hole since: its newer value shows.
    let saved = [score(5)]
    let edited = PhoneState.playing(round(strokes: 6))
    XCTAssertEqual(after(edited, saved, seconds: ConfirmedEntry.grace - 1), saved)
    XCTAssertEqual(after(edited, saved, seconds: ConfirmedEntry.grace), [])
  }
}
