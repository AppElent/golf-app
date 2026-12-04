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

  private func entry(_ strokes: Int?, putts: Int? = nil, pickedUp: Bool = false, roundId: String = "r1")
    -> Outbox.Entry
  {
    Outbox.Entry(
      id: UUID().uuidString, kind: .score, roundId: roundId, holeIndex: 0,
      score: ScoreEntry(strokes: strokes, putts: putts, pickedUp: pickedUp), enteredAt: savedAt)
  }

  private func move(to holeIndex: Int) -> Outbox.Entry {
    Outbox.Entry(
      id: UUID().uuidString, kind: .hole, roundId: "r1", holeIndex: holeIndex, score: nil,
      enteredAt: savedAt)
  }

  /// Saved by the phone while its last context was `phone`.
  private func saved(_ entries: [Outbox.Entry], phone: PhoneState? = .playing(WatchRound(
    id: "r1", course: "Test", holeIndex: 0,
    holes: [WatchHole(label: "1", par: 4, si: 1), WatchHole(label: "2", par: 3, si: 2)])))
    -> [ConfirmedEntry]
  {
    ConfirmedEntry.adding(entries, to: [], phone: phone)
  }

  private func after(_ state: PhoneState?, _ confirmed: [ConfirmedEntry]) -> [ConfirmedEntry] {
    ConfirmedEntry.remaining(confirmed, after: state)
  }

  func testAContextSentBeforeTheSaveKeepsTheEntry() {
    let confirmed = saved([entry(5, putts: 2)])
    let stale = PhoneState.playing(round(strokes: nil))
    XCTAssertEqual(after(stale, confirmed), confirmed)
    // Shown on top of the stale context: no older score flashes back.
    let shown = round(strokes: nil).applying(confirmed.map(\.entry))
    XCTAssertEqual(shown.holes[0].strokes, 5)
    XCTAssertEqual(shown.holes[0].putts, 2)
  }

  func testNoTimeLimitWhileOnlyTheStaleContextArrives() {
    // Connectivity lost right after "saved": the stale context is all the
    // watch has, however long ago the save was. It keeps the saved score.
    let confirmed = saved([entry(5)])
    var kept = confirmed
    for _ in 0..<3 { kept = after(.playing(round(strokes: nil)), kept) }
    XCTAssertEqual(kept, confirmed)
  }

  func testAContextThatShowsTheValueDropsTheEntry() {
    XCTAssertEqual(after(.playing(round(strokes: 5, putts: 2)), saved([entry(5, putts: 2)])), [])
    // Putts the watch left empty: the phone's own putts count as shown.
    XCTAssertEqual(after(.playing(round(strokes: 5, putts: 1)), saved([entry(5)])), [])
    XCTAssertEqual(after(.finished(round(strokes: 5, putts: 2)), saved([entry(5, putts: 2)])), [])
  }

  func testAnEntryThePhoneAlreadyShowsIsNotKept() {
    XCTAssertEqual(saved([entry(5)], phone: .playing(round(strokes: 5))), [])
  }

  func testAPickUpIsShownByAPickedUpHole() {
    var picked = round()
    picked.holes[0].pickedUp = true
    XCTAssertEqual(after(.playing(picked), saved([entry(nil, pickedUp: true)])), [])
    let notYet = saved([entry(nil, pickedUp: true)])
    XCTAssertEqual(after(.playing(round(strokes: nil)), notYet), notYet)
  }

  func testAHoleMoveIsShownByTheCurrentHole() {
    let moved = saved([move(to: 1)])
    XCTAssertEqual(after(.playing(round(holeIndex: 0)), moved), moved)
    XCTAssertEqual(after(.playing(round(holeIndex: 1)), moved), [])
  }

  func testAnotherRoundOrNoRoundDropsTheEntry() {
    let confirmed = saved([entry(5)])
    XCTAssertEqual(after(.playing(round(id: "r2")), confirmed), [])
    XCTAssertEqual(after(PhoneState.none, confirmed), [])
    XCTAssertEqual(after(nil, confirmed), [])
  }

  func testANewerPhoneValueWins() {
    // The phone changed the hole after the save: neither its value before
    // the save nor the watch's, so the phone's shows.
    XCTAssertEqual(after(.playing(round(strokes: 6)), saved([entry(5)])), [])
    XCTAssertEqual(after(.playing(round(holeIndex: 1)), saved([move(to: 0)], phone: .playing(round(holeIndex: 2)))), [])
  }

  func testALaterSaveRetiresTheEarlierOneForThatHole() {
    // 5 then 6 on one hole, both saved before a context arrives.
    let confirmed = saved([entry(5), entry(6)])
    XCTAssertEqual(confirmed.map(\.entry.score?.strokes), [6])
    // A context sent between the saves shows 5: 6 stays on top.
    let between = after(.playing(round(strokes: 5)), confirmed)
    XCTAssertEqual(between, confirmed)
    XCTAssertEqual(round(strokes: 5).applying(between.map(\.entry)).holes[0].strokes, 6)
    // The context showing 6 retires it, and nothing overlays 5.
    XCTAssertEqual(after(.playing(round(strokes: 6)), between), [])
  }

  func testALaterSaveInAnotherFlushRetiresTheEarlierOne() {
    let first = saved([entry(5)])
    let both = ConfirmedEntry.adding([entry(6)], to: first, phone: .playing(round(strokes: nil)))
    XCTAssertEqual(both.map(\.entry.score?.strokes), [6])
    XCTAssertEqual(after(.playing(round(strokes: nil)), both), both)
    XCTAssertEqual(after(.playing(round(strokes: 5)), both), both)
    XCTAssertEqual(after(.playing(round(strokes: 6)), both), [])
  }

  func testSavesForOtherHolesStay() {
    let otherHole = Outbox.Entry(
      id: "h2", kind: .score, roundId: "r1", holeIndex: 1,
      score: ScoreEntry(strokes: 3, putts: nil, pickedUp: false), enteredAt: savedAt)
    let confirmed = saved([entry(5), otherHole])
    XCTAssertEqual(confirmed.count, 2)
    // Hole 1 shows 5; hole 2 still shows its value from before the save.
    XCTAssertEqual(after(.playing(round(strokes: 5)), confirmed).map(\.entry.id), ["h2"])
  }
}
