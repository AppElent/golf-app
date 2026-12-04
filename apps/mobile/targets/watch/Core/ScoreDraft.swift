import Foundation

/// The score entry's two fields (design: Score entry, A2). The Crown, − and +
/// change the focused one.
public struct ScoreDraft: Equatable, Sendable {
  public enum Field: Sendable { case strokes, putts }

  /// The most strokes on one hole (the phone refuses more: `MAX_STROKES`).
  public static let maxStrokes = 20

  public var strokes: Int
  /// Empty until changed; the first change gives 2.
  public var putts: Int?
  public var pickedUp: Bool
  public var focus: Field = .strokes
  /// Putts were entered here, or the hole already had them: they are sent.
  public var puttsTouched: Bool

  private let par: Int

  /// Strokes start at par when the hole has no score; putts start empty.
  public init(hole: WatchHole) {
    par = hole.par
    strokes = hole.strokes ?? hole.par
    putts = hole.pickedUp ? nil : hole.putts
    pickedUp = hole.pickedUp
    puttsTouched = hole.putts != nil
  }

  public mutating func step(_ delta: Int) {
    guard delta != 0 else { return }
    switch focus {
    case .strokes: stepStrokes(delta)
    case .putts: stepPutts(delta)
    }
  }

  private mutating func stepStrokes(_ delta: Int) {
    if pickedUp {
      // + or Crown up sets strokes back to par.
      guard delta > 0 else { return }
      pickedUp = false
      strokes = par
      return
    }
    strokes = min(max(strokes + delta, 1), Self.maxStrokes)
    // Putts never exceed strokes; lowering strokes lowers putts with it.
    if let p = putts, p > strokes { putts = strokes }
  }

  private mutating func stepPutts(_ delta: Int) {
    guard !pickedUp else { return }
    puttsTouched = true
    guard let current = putts else {
      putts = min(2, strokes)
      return
    }
    putts = min(max(current + delta, 0), strokes)
  }

  public mutating func pickUp() {
    pickedUp = true
    focus = .strokes
  }

  /// What the outbox sends.
  public var entry: ScoreEntry {
    pickedUp
      ? ScoreEntry(strokes: nil, putts: nil, pickedUp: true)
      : ScoreEntry(strokes: strokes, putts: puttsTouched ? putts : nil, pickedUp: false)
  }
}

public struct ScoreEntry: Equatable, Codable, Sendable {
  public var strokes: Int?
  public var putts: Int?
  public var pickedUp: Bool

  public init(strokes: Int?, putts: Int?, pickedUp: Bool) {
    self.strokes = strokes
    self.putts = putts
    self.pickedUp = pickedUp
  }
}
