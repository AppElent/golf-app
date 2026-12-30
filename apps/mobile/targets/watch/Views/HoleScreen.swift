import SwiftUI

/// The hole being played (design: Hole, A1/A3/A4): par, Front/Center/Back
/// from the phone, and the pill that opens the score entry.
struct HoleScreen: View {
  @EnvironmentObject private var store: WatchStore
  @Environment(\.isLuminanceReduced) private var dimmed
  let round: WatchRound
  @State private var scoring: ScoringHole?

  var body: some View {
    let hole = round.hole ?? WatchHole(label: "", par: 0, si: 0)
    let totals = RoundTotals(round.holes)
    VStack(spacing: 2) {
      subLine(hole, totals: totals)
      distances
      Spacer(minLength: 0)
      if !dimmed { pill(hole, totals: totals) }
      if store.pendingScores > 0 && !store.reachable {
        Text("\(store.pendingScores) score waiting · sends when your iPhone is back")
          .font(.system(size: 11))
          .foregroundStyle(Theme.muted)
          .multilineTextAlignment(.center)
          .lineLimit(2)
      }
    }
    .toolbar {
      // The title in green, left of the clock (design: Hole).
      ToolbarItem(placement: .topBarLeading) {
        Text("Hole \(hole.label)")
          .font(.headline)
          .foregroundStyle(Theme.green)
      }
    }
    .sheet(item: $scoring) {
      ScoreEntrySheet(round: $0.round, holeIndex: $0.holeIndex)
    }
    #if DEBUG
      // Simulator only (`-FairwayWatchOpen score|club`): opens the score
      // entry, or its tee club picker, since the simulator takes no
      // scripted taps.
      .onAppear {
        if UserDefaults.standard.string(forKey: "FairwayWatchOpen") != nil {
          scoring = ScoringHole(round: round, holeIndex: round.holeIndex)
        }
      }
    #endif
  }

  @ViewBuilder private func subLine(_ hole: WatchHole, totals: RoundTotals) -> some View {
    Group {
      if !store.reachable && store.phone != nil {
        Text("iPhone out of reach").foregroundStyle(Theme.yellow)
      } else if round.onTee {
        Text("On the tee · Par \(hole.par) · SI \(hole.si)")
      } else if hole.hasResult, !hole.pickedUp, let strokes = hole.strokes {
        Text(
          [
            String(localized: "Par \(hole.par)"), String(localized: "\(strokes) strokes"),
            hole.putts.map { String(localized: "\($0) putts") },
          ].compactMap { $0 }.joined(separator: " · "))
      } else if totals.scored > 0 {
        Text("Par \(hole.par) · SI \(hole.si) · total \(RoundMath.formatVsPar(totals.toPar))")
      } else {
        Text("Par \(hole.par) · SI \(hole.si)")
      }
    }
    .font(.system(size: 14).monospacedDigit())
    .foregroundStyle(Theme.muted)
    .lineLimit(1)
    .minimumScaleFactor(0.7)
  }

  private var stale: Bool { !store.reachable }

  @ViewBuilder private var distances: some View {
    let d = round.distances
    let accent = dimmed ? Theme.text : (stale ? Theme.muted : Theme.yellow)
    VStack(spacing: 0) {
      Group {
        if stale, let at = d?.at {
          Text("CENTER · \(at.formatted(date: .omitted, time: .shortened))")
        } else {
          HStack(spacing: 3) {
            Text("CENTER")
            if let plays = d?.playsLike {
              Text("· plays \(plays)")
                .foregroundStyle(dimmed ? Theme.muted : Theme.text)
                .accessibilityLabel(Text("plays \(plays) \(round.unit)"))
            }
          }
          .lineLimit(1)
          .minimumScaleFactor(0.75)
        }
      }
      .font(.system(size: 11, weight: .semibold))
      .foregroundStyle(Theme.muted)
      HStack(alignment: .firstTextBaseline, spacing: 2) {
        Text(d.map { "\($0.center)" } ?? "–")
          .numbers(58, .heavy)
          .foregroundStyle(d == nil ? Theme.muted : accent)
          .minimumScaleFactor(0.6)
        Text(round.unit)
          .font(.system(size: 16, weight: .semibold))
          .foregroundStyle(Theme.muted)
      }
      .accessibilityElement(children: .combine)
      HStack {
        side("FRONT", d?.front)
        Spacer()
        side("BACK", d?.back)
      }
    }
  }

  private func side(_ label: LocalizedStringKey, _ value: Int?) -> some View {
    HStack(alignment: .firstTextBaseline, spacing: 4) {
      Text(label)
        .font(.system(size: 11, weight: .semibold))
        .foregroundStyle(Theme.muted)
      Text(value.map(String.init) ?? "–")
        .numbers(21, .semibold)
        .foregroundStyle(value == nil || stale ? Theme.muted : Theme.text)
    }
    .accessibilityElement(children: .combine)
  }

  @ViewBuilder private func pill(_ hole: WatchHole, totals: RoundTotals) -> some View {
    let total = RoundMath.formatVsPar(totals.toPar)
    Button {
      scoring = ScoringHole(round: round, holeIndex: round.holeIndex)
    } label: {
      Group {
        if store.pendingEntry(holeIndex: round.holeIndex) != nil {
          HStack(spacing: 4) {
            Circle().fill(Theme.yellow).frame(width: 7, height: 7)
            Text("Waiting for iPhone · \(total)")
          }
        } else if hole.hasResult {
          Label {
            Text("Saved · \(total)")
          } icon: {
            Image(systemName: "checkmark")
          }
        } else {
          Text("Score hole \(hole.label)")
        }
      }
      .font(.system(size: 15, weight: .semibold))
      .lineLimit(1)
      .minimumScaleFactor(0.7)
      .frame(maxWidth: .infinity, minHeight: 40)
    }
    .buttonStyle(.borderedProminent)
    .tint(hole.hasResult ? Theme.row : Theme.yellow)
    .foregroundStyle(hole.hasResult ? Theme.text : Theme.onYellow)
    .clipShape(Capsule())
  }
}
