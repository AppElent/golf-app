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
  /// The club off the tee on a par 4 or 5 (APP-2346): the hole's stored
  /// club, or on a hole without a result the phone's starting club.
  public private(set) var teeClub: TeeClub?
  /// Picked here: it is sent, as chosen.
  public private(set) var clubTouched = false

  private let par: Int
  /// The hole had no result when the sheet opened: the club shown is saved
  /// with the first score, untouched too, as the phone's sheet does.
  private let firstEntry: Bool

  /// Strokes start at par when the hole has no score; putts start empty.
  public init(hole: WatchHole) {
    par = hole.par
    strokes = hole.strokes ?? hole.par
    putts = hole.pickedUp ? nil : hole.putts
    pickedUp = hole.pickedUp
    puttsTouched = hole.putts != nil
    teeClub = hole.recordsTeeClub ? hole.teeClub : nil
    firstEntry = !hole.hasResult
  }

  /// The golfer picked `club` from their bag: chosen, so Stats count it.
  public mutating func pick(_ club: BagClub) {
    guard par == 4 || par == 5 else { return }
    teeClub = TeeClub(name: club.name, clubId: club.clubId, chosen: true)
    clubTouched = true
  }

  /// The club the entry sends: a picked one; else on a first entry the club
  /// shown, marked as the starting club so a result stored elsewhere since
  /// keeps its own (the phone's starting par rule, APP-925); else none, so
  /// the stored club stays.
  private var sentClub: (club: TeeClub, starting: Bool)? {
    guard let teeClub, par == 4 || par == 5 else { return nil }
    if clubTouched { return (teeClub, false) }
    return firstEntry ? (teeClub, true) : nil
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
    let club = sentClub
    return pickedUp
      ? ScoreEntry(
        strokes: nil, putts: nil, pickedUp: true, teeClub: club?.club,
        startingClub: club?.starting ?? false)
      : ScoreEntry(
        strokes: strokes, putts: puttsTouched ? putts : nil, pickedUp: false, teeClub: club?.club,
        startingClub: club?.starting ?? false)
  }
}

public struct ScoreEntry: Equatable, Codable, Sendable {
  public var strokes: Int?
  public var putts: Int?
  public var pickedUp: Bool
  /// The tee club to save with the score; nil keeps the stored one. An entry
  /// queued by an older watch app decodes without it.
  public var teeClub: TeeClub?
  /// `teeClub` is the untouched starting club: a result stored meanwhile
  /// keeps its own club.
  public var startingClub: Bool

  public init(
    strokes: Int?, putts: Int?, pickedUp: Bool, teeClub: TeeClub? = nil, startingClub: Bool = false
  ) {
    self.strokes = strokes
    self.putts = putts
    self.pickedUp = pickedUp
    self.teeClub = teeClub
    self.startingClub = teeClub != nil && startingClub
  }

  private enum CodingKeys: String, CodingKey {
    case strokes, putts, pickedUp, teeClub, startingClub
  }

  public init(from decoder: Decoder) throws {
    let c = try decoder.container(keyedBy: CodingKeys.self)
    self.init(
      strokes: try c.decodeIfPresent(Int.self, forKey: .strokes),
      putts: try c.decodeIfPresent(Int.self, forKey: .putts),
      pickedUp: try c.decode(Bool.self, forKey: .pickedUp),
      teeClub: try c.decodeIfPresent(TeeClub.self, forKey: .teeClub),
      startingClub: try c.decodeIfPresent(Bool.self, forKey: .startingClub) ?? false)
  }
}
