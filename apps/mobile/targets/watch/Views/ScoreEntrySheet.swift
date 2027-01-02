import SwiftUI

/// The hole a score sheet was opened for, pinned with its round: a hole or
/// round change from the phone while the sheet is open does not move the save.
struct ScoringHole: Identifiable {
  let round: WatchRound
  let holeIndex: Int
  var id: String { "\(round.id)#\(holeIndex)" }
}

/// Strokes and putts for one hole (design: Score entry, A2). The Crown, −
/// and + change the focused field; Save hands the score to the outbox.
struct ScoreEntrySheet: View {
  @EnvironmentObject private var store: WatchStore
  @Environment(\.dismiss) private var dismiss
  @Environment(\.dynamicTypeSize) private var typeSize
  let round: WatchRound
  let holeIndex: Int

  @State private var draft: ScoreDraft
  @State private var crown = 0.0
  @State private var pickingUp = false
  @State private var choosingClub = false

  init(round: WatchRound, holeIndex: Int) {
    self.round = round
    self.holeIndex = holeIndex
    let hole = round.holes[safe: holeIndex] ?? WatchHole(label: "", par: 4, si: 0)
    _draft = State(initialValue: ScoreDraft(hole: hole))
    #if DEBUG
      _choosingClub = State(
        initialValue: UserDefaults.standard.string(forKey: "FairwayWatchOpen") == "club")
    #endif
  }

  private var hole: WatchHole { round.holes[safe: holeIndex] ?? WatchHole(label: "", par: 4, si: 0) }
  private var large: Bool { typeSize.isAccessibilitySize }

  var body: some View {
    NavigationStack {
      VStack(spacing: 6) {
        HStack(spacing: 6) {
          field(.strokes, caption: "STROKES", value: draft.pickedUp ? nil : draft.strokes)
            .onLongPressGesture { pickingUp = true }
          field(.putts, caption: "PUTTS", value: draft.pickedUp ? nil : draft.putts)
            .opacity(draft.pickedUp ? 0.4 : 1)
        }
        if !large {
          Text(resultText)
            .font(.system(size: 14).monospacedDigit())
            .foregroundStyle(Theme.muted)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
        }
        if showsClub { clubRow }
      }
      .focusable()
      .digitalCrownRotation(
        $crown, from: -1000, through: 1000, by: 1, sensitivity: .low, isContinuous: false,
        isHapticFeedbackEnabled: true
      )
      .onChange(of: crown) { old, new in
        draft.step(Int(new.rounded()) - Int(old.rounded()))
      }
      .navigationTitle(Text("Hole \(hole.label)"))
      .navigationDestination(isPresented: $choosingClub) {
        TeeClubPicker(clubs: round.clubs, current: draft.teeClub) { club in
          draft.pick(club)
          choosingClub = false
        }
      }
      .toolbar {
        ToolbarItemGroup(placement: .bottomBar) {
          Button {
            draft.step(-1)
          } label: {
            Image(systemName: "minus")
          }
          .accessibilityLabel(Text("Less"))
          Button {
            store.save(draft, roundId: round.id, holeIndex: holeIndex)
            dismiss()
          } label: {
            Text("Save")
          }
          .tint(Theme.green)
          .controlSize(.large)
          Button {
            draft.step(1)
          } label: {
            Image(systemName: "plus")
          }
          .accessibilityLabel(Text("More"))
        }
      }
      .confirmationDialog(Text("Hole \(hole.label)"), isPresented: $pickingUp) {
        Button("Picked up") { draft.pickUp() }
      } message: {
        Text("No score on this hole") + Text(verbatim: "\n") + Text("Other players · On your iPhone")
      }
    }
  }

  /// A par 4 or 5 of a round that records the tee club (APP-2346).
  private var showsClub: Bool { hole.recordsTeeClub && !round.clubs.isEmpty }

  /// The club off the tee: the phone's starting club until picked here, so
  /// Save stays the only step (design: `designs/watch/tee-club_final.md`).
  private var clubRow: some View {
    let name = draft.teeClub?.name ?? String(localized: "No club")
    return Button {
      choosingClub = true
    } label: {
      HStack(spacing: 4) {
        Text("Tee club")
          .foregroundStyle(Theme.muted)
          .lineLimit(1)
          .fixedSize()
        Spacer(minLength: 4)
        Text(verbatim: name)
          .foregroundStyle(Theme.text)
          .fontWeight(.semibold)
          .lineLimit(1)
          .minimumScaleFactor(0.7)
        Image(systemName: "chevron.right")
          .font(.system(size: 11, weight: .semibold))
          .foregroundStyle(Theme.muted)
      }
      .font(.system(size: 14))
      .padding(.horizontal, 10)
      .frame(maxWidth: .infinity, minHeight: 32)
      .background(Theme.row, in: Capsule())
    }
    .buttonStyle(.plain)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text("Tee club"))
    .accessibilityValue(Text(verbatim: name))
    .accessibilityAddTraits(.isButton)
  }

  private func field(_ which: ScoreDraft.Field, caption: LocalizedStringKey, value: Int?) -> some View {
    let focused = draft.focus == which
    return Button {
      draft.focus = which
    } label: {
      VStack(spacing: 0) {
        Text(caption)
          .font(.system(size: 11, weight: .semibold))
          .foregroundStyle(focused ? Theme.green : Theme.muted)
        Text(value.map(String.init) ?? "–")
          .numbers(large ? 52 : 46, .semibold)
          .foregroundStyle(Theme.text)
          .minimumScaleFactor(0.6)
      }
      .frame(maxWidth: .infinity, minHeight: showsClub ? 64 : 76)
      .background(Theme.row, in: RoundedRectangle(cornerRadius: 12))
      .overlay(
        RoundedRectangle(cornerRadius: 12).stroke(focused ? Theme.green : .clear, lineWidth: 2))
    }
    .buttonStyle(.plain)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(caption))
    .accessibilityValue(Text(accessibilityValue(which, value)))
    .accessibilityHint(Text("Turn the Crown to change it."))
  }

  private func accessibilityValue(_ which: ScoreDraft.Field, _ value: Int?) -> String {
    guard let value else { return "–" }
    if which == .strokes, let name = ResultLine(draft: draft, par: hole.par, received: hole.received, stableford: false).name {
      return "\(value), \(Self.name(name))"
    }
    return "\(value)"
  }

  private var resultText: String {
    let line = ResultLine(
      draft: draft, par: hole.par, received: hole.received, stableford: round.stableford)
    var parts: [String] = []
    if line.pickedUp {
      parts.append(String(localized: "Picked up"))
    } else if let name = line.name {
      parts.append(Self.name(name))
    }
    if let diff = line.diff { parts.append(diff) }
    if let points = line.points { parts.append(String(localized: "\(points) pt")) }
    return parts.joined(separator: " · ")
  }

  static func name(_ name: ResultName) -> String {
    switch name {
    case .albatross: String(localized: "Albatross")
    case .eagle: String(localized: "Eagle")
    case .birdie: String(localized: "Birdie")
    case .par: String(localized: "Par")
    case .bogey: String(localized: "Bogey")
    case .double: String(localized: "Double bogey")
    case .triple: String(localized: "Triple bogey")
    }
  }
}

/// The golfer's bag, the current club checked (by its bag id, else by name,
/// as the phone's menu). Picking one closes the list.
struct TeeClubPicker: View {
  let clubs: [BagClub]
  let current: TeeClub?
  let onPick: (BagClub) -> Void

  var body: some View {
    List(clubs) { club in
      Button {
        onPick(club)
      } label: {
        HStack {
          Text(verbatim: club.name)
          Spacer()
          if checked(club) {
            Image(systemName: "checkmark")
              .foregroundStyle(Theme.green)
          }
        }
        .frame(minHeight: Theme.rowHeight)
      }
      .accessibilityAddTraits(checked(club) ? .isSelected : [])
    }
    .navigationTitle(Text("Tee club"))
  }

  private func checked(_ club: BagClub) -> Bool {
    guard let current else { return false }
    if let id = current.clubId, clubs.contains(where: { $0.clubId == id }) {
      return club.clubId == id
    }
    // By name only when one club has it, as the phone's choices do.
    let named = clubs.filter { $0.name.lowercased() == current.name.lowercased() }
    return named.count == 1 && named[0].id == club.id
  }
}
