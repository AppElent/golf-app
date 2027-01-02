import XCTest

@testable import FairwayWatchCore

final class ScoringTests: XCTestCase {
  private let par4 = WatchHole(label: "7", par: 4, si: 3)

  func testStrokesStartAtParPuttsEmpty() {
    let draft = ScoreDraft(hole: par4)
    XCTAssertEqual(draft.strokes, 4)
    XCTAssertNil(draft.putts)
    XCTAssertEqual(draft.entry, ScoreEntry(strokes: 4, putts: nil, pickedUp: false))
  }

  func testAnExistingScoreIsEdited() {
    let draft = ScoreDraft(hole: WatchHole(label: "7", par: 4, si: 3, strokes: 6, putts: 3))
    XCTAssertEqual(draft.entry, ScoreEntry(strokes: 6, putts: 3, pickedUp: false))
  }

  /// APP-2160: the phone checks the score is entered over the stored row.
  func testTheEntryCarriesTheRowItWasEnteredOver() {
    var draft = ScoreDraft(
      hole: WatchHole(
        label: "7", par: 4, si: 3, strokes: 6, putts: 3, revision: 4, op: "phone:abc"))
    draft.step(-1)
    XCTAssertEqual(
      draft.entry,
      ScoreEntry(strokes: 5, putts: 3, pickedUp: false, baseRevision: 4, baseOp: "phone:abc"))
    draft.pickUp()
    XCTAssertEqual(
      draft.entry,
      ScoreEntry(strokes: nil, putts: nil, pickedUp: true, baseRevision: 4, baseOp: "phone:abc"))
  }

  /// APP-2160: no row is revision 0 from the phone; a context from an older
  /// phone has none, and the score then goes without a base.
  func testNoRowIsRevisionZeroAndAnOlderPhoneGivesNoBase() {
    let fresh = ScoreDraft(hole: WatchHole(label: "7", par: 4, si: 3, revision: 0))
    XCTAssertEqual(fresh.entry, ScoreEntry(strokes: 4, putts: nil, pickedUp: false, baseRevision: 0))
    let older = ScoreDraft(hole: WatchHole(label: "7", par: 4, si: 3, strokes: 5))
    XCTAssertNil(older.entry.baseRevision)
    XCTAssertNil(older.entry.baseOp)
  }

  func testFirstPuttChangeGivesTwoAndNeverMoreThanStrokes() {
    var draft = ScoreDraft(hole: par4)
    draft.focus = .putts
    draft.step(-1)
    XCTAssertEqual(draft.putts, 2)
    draft.step(5)
    XCTAssertEqual(draft.putts, 4)
    draft.focus = .strokes
    draft.step(-2)
    XCTAssertEqual(draft.strokes, 2)
    XCTAssertEqual(draft.putts, 2)
    draft.step(-5)
    XCTAssertEqual(draft.strokes, 1)
    XCTAssertEqual(draft.putts, 1)
    draft.step(100)
    XCTAssertEqual(draft.strokes, ScoreDraft.maxStrokes)
  }

  func testPickedUpAndBack() {
    var draft = ScoreDraft(hole: WatchHole(label: "7", par: 4, si: 3, strokes: 7, putts: 2))
    draft.pickUp()
    XCTAssertEqual(draft.entry, ScoreEntry(strokes: nil, putts: nil, pickedUp: true))
    draft.step(-1)
    XCTAssertTrue(draft.pickedUp)
    draft.step(1)
    XCTAssertFalse(draft.pickedUp)
    XCTAssertEqual(draft.strokes, 4)
  }

  func testResultLineAsTheScoreSheet() {
    func line(_ strokes: Int, stableford: Bool = false, received: Int = 0) -> ResultLine {
      var draft = ScoreDraft(hole: par4)
      draft.step(strokes - 4)
      return ResultLine(draft: draft, par: 4, received: received, stableford: stableford)
    }
    XCTAssertEqual(line(5).name, .bogey)
    XCTAssertEqual(line(5).diff, "+1")
    XCTAssertNil(line(4).diff)
    XCTAssertEqual(line(4).name, .par)
    XCTAssertEqual(line(8).name, nil)
    XCTAssertEqual(line(8).diff, "+4")
    XCTAssertEqual(line(3).diff, "\u{2212}1")
    let stableford = line(6, stableford: true, received: 1)
    XCTAssertEqual(stableford.name, .double)
    XCTAssertNil(stableford.diff)
    XCTAssertEqual(stableford.points, 1)
    var picked = ScoreDraft(hole: par4)
    picked.pickUp()
    let pickedLine = ResultLine(draft: picked, par: 4, received: 0, stableford: true)
    XCTAssertTrue(pickedLine.pickedUp)
    XCTAssertEqual(pickedLine.points, 0)
  }

  func testTotals() {
    let totals = RoundTotals([
      WatchHole(label: "1", par: 4, si: 1, received: 1, strokes: 5, putts: 2),
      WatchHole(label: "2", par: 3, si: 2, pickedUp: true),
      WatchHole(label: "3", par: 5, si: 3, strokes: 4, putts: 1),
      WatchHole(label: "4", par: 4, si: 4),
    ])
    XCTAssertEqual(totals.toPar, 0)
    XCTAssertEqual(totals.strokes, 9)
    XCTAssertEqual(totals.putts, 3)
    XCTAssertEqual(totals.points, 2 + 0 + 3)
    XCTAssertEqual(totals.played, 3)
    XCTAssertEqual(totals.scored, 2)
    XCTAssertEqual(RoundMath.formatVsPar(0), "E")
    XCTAssertEqual(RoundMath.formatVsPar(3), "+3")
  }
}
