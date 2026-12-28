import Foundation
import XCTest

@testable import FairwayWatchCore

final class PhoneStateTests: XCTestCase {
  /// As `watchContext` builds it on the phone, after WatchConnectivity.
  private func context(_ round: [String: Any], state: String = "playing") -> [String: Any] {
    ["v": 1, "state": state, "round": round, "sentAt": 1_733_300_000.0]
  }

  private let round: [String: Any] = [
    "id": "r1", "course": "De Oosterhoutse", "holeIndex": 1, "unit": "yd", "stableford": true,
    "onTee": true,
    "standing": ["title": "Eric 1 UP"],
    "distances": ["front": 140, "center": 155, "back": 170, "at": 1_733_300_000_000.0],
    "holes": [
      [
        "label": "1", "par": 4, "si": 3, "received": 0, "strokes": 5, "putts": 2, "revision": 3,
        "op": "phone:abc",
      ],
      ["label": "2", "par": 3, "si": 1, "received": 1, "pickedUp": true],
      ["label": "3", "par": 5, "si": 2, "received": 1],
    ],
  ]

  func testReadsTheRoundThePhoneSends() throws {
    guard case .playing(let r) = PhoneState.read(context(round)) else { return XCTFail("not playing") }
    XCTAssertEqual(r.id, "r1")
    XCTAssertEqual(r.hole?.label, "2")
    XCTAssertEqual(r.unit, "yd")
    XCTAssertTrue(r.stableford)
    XCTAssertTrue(r.onTee)
    XCTAssertEqual(r.standing, Standing(title: "Eric 1 UP", sub: nil))
    XCTAssertEqual(r.distances?.center, 155)
    XCTAssertNil(r.distances?.playsLike)
    XCTAssertEqual(r.distances?.at, Date(timeIntervalSince1970: 1_733_300_000))
    XCTAssertEqual(
      r.holes[0],
      WatchHole(label: "1", par: 4, si: 3, strokes: 5, putts: 2, revision: 3, op: "phone:abc"))
    XCTAssertTrue(r.holes[1].pickedUp)
    XCTAssertNil(r.holes[2].strokes)
    // No row on the phone, or an older phone build: no base.
    XCTAssertNil(r.holes[2].revision)
    XCTAssertNil(r.holes[2].op)
  }

  func testPlaysLikeReachesTheComplicationInThePhoneUnit() throws {
    var payload = round
    var distances = try XCTUnwrap(round["distances"] as? [String: Any])
    distances["playsLike"] = 162.0
    payload["distances"] = distances
    guard case .playing(let read) = PhoneState.read(context(payload)) else { return XCTFail() }
    XCTAssertEqual(read.distances?.center, 155)
    XCTAssertEqual(read.distances?.playsLike, 162)
    XCTAssertEqual(ComplicationSnapshot(round: read).playsLike, 162)
  }

  func testNumbersMayArriveAsDoubles() {
    var r = round
    r["holeIndex"] = 2.0
    guard case .playing(let read) = PhoneState.read(context(r)) else { return XCTFail() }
    XCTAssertEqual(read.holeIndex, 2)
  }

  func testReadsTheRevisionPastThirtyTwoBits() {
    var c = context(round)
    XCTAssertNil(PhoneState.revision(c))
    c["rev"] = 1_733_300_000_123 as Double
    XCTAssertEqual(PhoneState.revision(c), 1_733_300_000_123)
    c["rev"] = NSNumber(value: Int64(1_733_300_000_124))
    XCTAssertEqual(PhoneState.revision(c), 1_733_300_000_124)
    c["rev"] = "soon"
    XCTAssertNil(PhoneState.revision(c))
  }

  func testKeepsTheNewestOfAContextAndATransfer() {
    let c = context(round)
    XCTAssertTrue(PhoneState.isNewer(c, than: nil))
    XCTAssertTrue(PhoneState.isNewer(c, than: 1_733_299_999.999))
    // The same send over the other channel, and an older one arriving late.
    XCTAssertFalse(PhoneState.isNewer(c, than: 1_733_300_000))
    XCTAssertFalse(PhoneState.isNewer(c, than: 1_733_300_001))
    XCTAssertTrue(PhoneState.isNewer(["v": 1, "state": "none"], than: 1_733_300_001))
  }

  func testNoneFinishedAndUnknown() {
    XCTAssertEqual(PhoneState.read(["v": 1, "state": "none"]), PhoneState.none)
    guard case .finished = PhoneState.read(context(round, state: "finished")) else { return XCTFail() }
    XCTAssertNil(PhoneState.read(["v": 2, "state": "none"]))
    XCTAssertNil(PhoneState.read(["state": "none"]))
    XCTAssertNil(PhoneState.read(context(["id": "r1", "holeIndex": 0, "holes": []])))
  }

  func testWithoutDistancesOrStanding() {
    var r = round
    r["distances"] = nil
    r["standing"] = nil
    guard case .playing(let read) = PhoneState.read(context(r)) else { return XCTFail() }
    XCTAssertNil(read.distances)
    XCTAssertNil(read.standing)
  }
}
