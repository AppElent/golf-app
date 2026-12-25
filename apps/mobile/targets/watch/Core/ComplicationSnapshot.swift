import Foundation

/// What a complication shows (design: Complications). The watch app writes
/// it to the app group; the widget extension reads it
/// (`targets/watch-widget/ComplicationSnapshot.swift` mirrors the keys).
public struct ComplicationSnapshot: Codable, Equatable, Sendable {
  public var playing: Bool
  public var hole: String
  public var par: Int
  /// "+3", "E"; empty before any score.
  public var score: String
  public var front: Int?
  public var center: Int?
  public var playsLike: Int?
  public var back: Int?
  public var unit: String
  public var played: Int
  public var holeCount: Int

  public static let none = ComplicationSnapshot(
    playing: false, hole: "", par: 0, score: "", front: nil, center: nil, back: nil, unit: "m",
    played: 0, holeCount: 0)

  public init(
    playing: Bool, hole: String, par: Int, score: String, front: Int?, center: Int?, back: Int?,
    unit: String, played: Int, holeCount: Int
  ) {
    self.playing = playing
    self.hole = hole
    self.par = par
    self.score = score
    self.front = front
    self.center = center
    self.back = back
    self.unit = unit
    self.played = played
    self.holeCount = holeCount
  }

  public init(round: WatchRound?) {
    guard let round, let hole = round.hole else {
      self = .none
      return
    }
    let totals = RoundTotals(round.holes)
    self.init(
      playing: true, hole: hole.label, par: hole.par,
      score: totals.scored == 0 ? "" : RoundMath.formatVsPar(totals.toPar),
      front: round.distances?.front, center: round.distances?.center, back: round.distances?.back,
      unit: round.unit, played: totals.played, holeCount: round.holes.count)
    playsLike = round.distances?.playsLike
  }
}
