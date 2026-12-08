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

  /// `entries` saved by the phone at revision `rev`, while its last context
  /// was `phone` at `phoneRev`.
  private func saved(
    _ entries: [Outbox.Entry], rev: Double?, to confirmed: [ConfirmedEntry] = [],
    phone: PhoneState? = .playing(WatchRound(
      id: "r1", course: "Test", holeIndex: 0,
      holes: [WatchHole(label: "1", par: 4, si: 1), WatchHole(label: "2", par: 3, si: 2)])),
    phoneRev: Double? = 10
  ) -> [ConfirmedEntry] {
    var revs: [String: Double] = [:]
    for entry in entries { revs[entry.id] = rev }
    return ConfirmedEntry.adding(entries, revs: revs, to: confirmed, phone: phone, phoneRev: phoneRev)
  }

  private func after(_ state: PhoneState?, rev: Double?, _ confirmed: [ConfirmedEntry])
    -> [ConfirmedEntry]
  {
    ConfirmedEntry.remaining(confirmed, after: state, rev: rev)
  }

  private func shown(_ state: WatchRound, _ confirmed: [ConfirmedEntry]) -> Int? {
    state.applying(confirmed.map(\.entry)).holes[0].strokes
  }

  func testADelayedContextFromBeforeTheSaveKeepsTheEntry() {
    // The watch last saw 4. The phone queues a context showing 5, then the
    // watch saves 6, and that context lands after the "saved" answer. It
    // shows neither 4 nor an earlier watch save: only its revision says it
    // predates the save.
    let confirmed = saved([entry(6)], rev: 12, phone: .playing(round(strokes: 4)), phoneRev: 10)
    let delayed = round(strokes: 5)
    let kept = after(.playing(delayed), rev: 11, confirmed)
    XCTAssertEqual(kept, confirmed)
    XCTAssertEqual(shown(delayed, kept), 6)
    // The context read after the save retires it.
    XCTAssertEqual(after(.playing(round(strokes: 6)), rev: 13, kept), [])
  }

  func testANewerPhoneEditBackToAnEarlierValueShows() {
    // The context showing 6 is coalesced away; the phone then changes the
    // hole back to 4, the value the watch saw before the save. Read after
    // the save, it wins.
    let confirmed = saved([entry(6)], rev: 12, phone: .playing(round(strokes: 4)), phoneRev: 10)
    let edited = round(strokes: 4)
    let kept = after(.playing(edited), rev: 14, confirmed)
    XCTAssertEqual(kept, [])
    XCTAssertEqual(shown(edited, kept), 4)
  }

  func testAContextFromBeforeTheSaveThatShowsItKeepsTheEntryHarmlessly() {
    // The value alone retires nothing: a later stale context could still
    // carry an older score. Shown on top, it shows the same.
    let confirmed = saved([entry(5, putts: 2)], rev: 12)
    let same = round(strokes: 5, putts: 2)
    let kept = after(.playing(same), rev: 11, confirmed)
    XCTAssertEqual(kept, confirmed)
    XCTAssertEqual(shown(same, kept), 5)
  }

  func testNoTimeLimitWhileOnlyStaleContextsArrive() {
    // Connectivity lost right after "saved": the stale context is all the
    // watch has, however long ago the save was.
    let confirmed = saved([entry(5)], rev: 12)
    var kept = confirmed
    for _ in 0..<3 { kept = after(.playing(round(strokes: nil)), rev: 10, kept) }
    XCTAssertEqual(kept, confirmed)
  }

  func testAContextAtTheSavesRevisionPredatesIt() {
    let confirmed = saved([entry(5)], rev: 12)
    XCTAssertEqual(after(.playing(round(strokes: nil)), rev: 12, confirmed), confirmed)
    XCTAssertEqual(after(.finished(round(strokes: 5)), rev: 13, confirmed), [])
  }

  func testAnAnswerThatComesAfterANewerContextIsNotKept() {
    // The first answer was lost; the resend's answer carries the save's
    // revision, and the watch already has a context read after it.
    XCTAssertEqual(saved([entry(5)], rev: 12, phone: .playing(round(strokes: 5)), phoneRev: 13), [])
    // Before the phone's first context, it is kept until one arrives.
    XCTAssertEqual(saved([entry(5)], rev: 12, phone: nil, phoneRev: nil).count, 1)
  }

  func testAHoleMoveIsOrderedTheSameWay() {
    let moved = saved([move(to: 1)], rev: 12)
    XCTAssertEqual(after(.playing(round(holeIndex: 0)), rev: 11, moved), moved)
    // The phone moved back to the first hole after the save: it shows.
    XCTAssertEqual(after(.playing(round(holeIndex: 0)), rev: 13, moved), [])
  }

  func testAHoleMoveTheContextAlreadyShowsKeepsItsDistances() {
    // The context showing hole 2 was read before the move's save resolved, so
    // the move stays applied while GPS-only updates reuse that revision.
    let moved = saved([move(to: 1)], rev: 12)
    let fix = Distances(front: 120, center: 130, back: 140, at: savedAt)
    var phone = round(holeIndex: 1)
    phone.onTee = true
    phone.distances = fix
    let kept = after(.playing(phone), rev: 11, moved)
    XCTAssertEqual(kept, moved)
    let shown = phone.applying(kept.map(\.entry))
    XCTAssertEqual(shown.holeIndex, 1)
    XCTAssertEqual(shown.distances, fix)
    XCTAssertTrue(shown.onTee)
    // Still on the earlier hole: the move clears the old hole's distances.
    var behind = round(holeIndex: 0)
    behind.distances = fix
    let moving = behind.applying(kept.map(\.entry))
    XCTAssertEqual(moving.holeIndex, 1)
    XCTAssertNil(moving.distances)
  }

  func testAnotherRoundOrNoRoundDropsTheEntry() {
    let confirmed = saved([entry(5)], rev: 12)
    XCTAssertEqual(after(.playing(round(id: "r2")), rev: 11, confirmed), [])
    XCTAssertEqual(after(PhoneState.none, rev: 11, confirmed), [])
    XCTAssertEqual(after(nil, rev: nil, confirmed), [])
  }

  func testWithoutRevisionsTheContextWins() {
    // A phone that sends no revisions: the order is unknown, so the next
    // context shows, as before revisions.
    XCTAssertEqual(saved([entry(5)], rev: nil, phone: .playing(round()), phoneRev: nil), [])
    let confirmed = saved([entry(5)], rev: 12, phone: nil, phoneRev: nil)
    XCTAssertEqual(after(.playing(round()), rev: nil, confirmed), [])
  }

  func testALaterSaveRetiresTheEarlierOneForThatHole() {
    // 5 then 6 on one hole, both saved before a context arrives.
    let first = saved([entry(5)], rev: 12)
    let both = saved([entry(6)], rev: 14, to: first)
    XCTAssertEqual(both.map(\.entry.score?.strokes), [6])
    // A context read between the saves shows 5: 6 stays on top.
    let between = after(.playing(round(strokes: 5)), rev: 13, both)
    XCTAssertEqual(between, both)
    XCTAssertEqual(shown(round(strokes: 5), between), 6)
    XCTAssertEqual(after(.playing(round(strokes: 6)), rev: 15, between), [])
  }

  func testSavesForOtherHolesStay() {
    let otherHole = Outbox.Entry(
      id: "h2", kind: .score, roundId: "r1", holeIndex: 1,
      score: ScoreEntry(strokes: 3, putts: nil, pickedUp: false), enteredAt: savedAt)
    let first = saved([entry(5)], rev: 12)
    let both = ConfirmedEntry.adding(
      [otherHole], revs: ["h2": 20], to: first, phone: .playing(round()), phoneRev: 10)
    XCTAssertEqual(both.count, 2)
    // Read after the first save, before the second.
    XCTAssertEqual(after(.playing(round(strokes: 5)), rev: 15, both).map(\.entry.id), ["h2"])
  }
}
