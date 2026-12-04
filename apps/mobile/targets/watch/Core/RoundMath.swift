import Foundation

/// The round's numbers as the phone counts them (`@fairway/core/scoring`):
/// gross against par over the holes scored, a picked-up hole counts nothing
/// to par and 0 Stableford points.
public struct RoundTotals: Equatable, Sendable {
  public var toPar: Int
  public var strokes: Int
  public var putts: Int
  public var points: Int
  /// Holes with a result, picked up included.
  public var played: Int
  /// Holes with strokes.
  public var scored: Int

  public init(_ holes: [WatchHole]) {
    var toPar = 0
    var strokes = 0
    var putts = 0
    var points = 0
    var played = 0
    var scored = 0
    for hole in holes {
      if hole.hasResult { played += 1 }
      putts += hole.pickedUp ? 0 : hole.putts ?? 0
      guard !hole.pickedUp, let s = hole.strokes else { continue }
      scored += 1
      toPar += s - hole.par
      strokes += s
      points += RoundMath.stablefordPoints(par: hole.par, strokes: s, received: hole.received)
    }
    self.toPar = toPar
    self.strokes = strokes
    self.putts = putts
    self.points = points
    self.played = played
    self.scored = scored
  }
}

public enum RoundMath {
  /// `stablefordPoints` in `@fairway/core/scoring`.
  public static func stablefordPoints(par: Int, strokes: Int?, received: Int) -> Int {
    guard let strokes else { return 0 }
    return max(0, 2 + par + received - strokes)
  }

  /// "+3", "E", "−2" with a real minus sign (`formatVsPar`).
  public static func formatVsPar(_ diff: Int) -> String {
    if diff == 0 { return "E" }
    return "\(diff > 0 ? "+" : "\u{2212}")\(abs(diff))"
  }

  /// The name of a result against par, as the score sheet's `resultName`:
  /// nil past a triple bogey ("+4" has no name).
  public static func resultName(toPar: Int) -> ResultName? {
    switch toPar {
    case ...(-3): return .albatross
    case -2: return .eagle
    case -1: return .birdie
    case 0: return .par
    case 1: return .bogey
    case 2: return .double
    case 3: return .triple
    default: return nil
    }
  }
}

public enum ResultName: String, Sendable {
  case albatross, eagle, birdie, par, bogey, double, triple
}

/// The result line under the score entry, as the score sheet's
/// `resultBadge`: "Bogey · +1"; Stableford shows points instead:
/// "Double bogey · 1 pt"; picked up "Picked up · 0 pt".
public struct ResultLine: Equatable, Sendable {
  public var pickedUp: Bool
  public var name: ResultName?
  /// "+1"; nil when the name says it all (par) or points replace it.
  public var diff: String?
  public var points: Int?

  public init(draft: ScoreDraft, par: Int, received: Int, stableford: Bool) {
    let strokes = draft.pickedUp ? nil : draft.strokes
    let points = stableford
      ? RoundMath.stablefordPoints(par: par, strokes: strokes, received: received) : nil
    self.pickedUp = strokes == nil
    self.points = points
    guard let strokes else {
      name = nil
      diff = nil
      return
    }
    let toPar = strokes - par
    let name = RoundMath.resultName(toPar: toPar)
    self.name = name
    let text = RoundMath.formatVsPar(toPar)
    if name == nil {
      diff = text
    } else {
      diff = points == nil && toPar != 0 ? text : nil
    }
  }
}
