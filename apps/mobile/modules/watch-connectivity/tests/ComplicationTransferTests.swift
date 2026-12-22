import XCTest

@testable import FairwayWatchLink

final class ComplicationTransferTests: XCTestCase {
  private func context(
    state: String = "playing", id: String = "r1", hole: Double = 1, strokes: Double? = 5,
    pickedUp: Bool = false, putts: Double = 2, center: Double = 155
  ) -> [String: Any] {
    var second: [String: Any] = ["label": "2", "par": 3.0, "putts": putts]
    if let strokes { second["strokes"] = strokes }
    if pickedUp { second["pickedUp"] = true }
    return [
      "v": 1.0, "state": state, "rev": center,
      "round": [
        "id": id, "holeIndex": hole, "distances": ["center": center],
        "holes": [["label": "1", "par": 4.0, "strokes": 4.0], second],
      ] as [String: Any],
    ]
  }

  private func sends(_ next: [String: Any], after last: [String: Any]) -> Bool {
    ComplicationTransfer.shouldSend(
      key: ComplicationTransfer.key(next), last: ComplicationTransfer.key(last), enabled: true,
      remaining: 1)
  }

  func testHoleScoreAndRoundStateSpendATransfer() {
    let before = context()
    XCTAssertTrue(sends(context(hole: 2), after: before))
    XCTAssertTrue(sends(context(strokes: 6), after: before))
    XCTAssertTrue(sends(context(strokes: nil), after: before))
    XCTAssertTrue(sends(context(strokes: nil, pickedUp: true), after: context(strokes: nil)))
    XCTAssertTrue(sends(context(id: "r2"), after: before))
    XCTAssertTrue(sends(context(state: "finished"), after: before))
    XCTAssertTrue(sends(["v": 1.0, "state": "none"], after: before))
  }

  func testDistancesAndPuttsDoNot() {
    XCTAssertFalse(sends(context(center: 90), after: context()))
    XCTAssertFalse(sends(context(putts: 3), after: context()))
    XCTAssertFalse(sends(["v": 1.0, "state": "none"], after: ["v": 1.0, "state": "none"]))
  }

  func testNeedsAComplicationOnTheFaceAndBudget() {
    func sends(enabled: Bool, remaining: Int) -> Bool {
      ComplicationTransfer.shouldSend(key: "a", last: nil, enabled: enabled, remaining: remaining)
    }
    XCTAssertTrue(sends(enabled: true, remaining: 1))
    XCTAssertFalse(sends(enabled: false, remaining: 50))
    XCTAssertFalse(sends(enabled: true, remaining: 0))
  }

  func testStampsOnlyCountUp() {
    XCTAssertEqual(ComplicationTransfer.stamp(now: 100, after: nil), 100)
    XCTAssertEqual(ComplicationTransfer.stamp(now: 100, after: 90), 100)
    // The phone's clock was set back.
    XCTAssertGreaterThan(ComplicationTransfer.stamp(now: 100, after: 200), 200)
  }
}
