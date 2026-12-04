import SwiftUI

/// Opens on the Hole screen; turning the Crown moves to the Scorecard below
/// it (design decision 3).
struct RootView: View {
  @EnvironmentObject private var store: WatchStore

  var body: some View {
    NavigationStack {
      content
        .containerBackground(Theme.background, for: .navigation)
    }
    .alert(
      Text("Score not saved"),
      isPresented: Binding(get: { store.refused != nil }, set: { if !$0 { store.refused = nil } }),
      presenting: store.refused
    ) { _ in
      Button("OK") { store.refused = nil }
    } message: { entry in
      Text(refusedText(entry))
    }
  }

  @ViewBuilder private var content: some View {
    switch store.phone {
    case nil:
      LoadingView()
    case .some(.none):
      NoRoundView()
    case .some(.finished):
      if let round = store.round { RoundFinishedView(round: round) } else { NoRoundView() }
    case .some(.playing):
      if let round = store.round {
        TabView {
          HoleScreen(round: round)
          ScorecardScreen(round: round)
        }
        .tabViewStyle(.verticalPage)
      } else {
        LoadingView()
      }
    }
  }

  private func refusedText(_ entry: Outbox.Entry) -> String {
    let label = store.round?.holes[safe: entry.holeIndex]?.label ?? "\(entry.holeIndex + 1)"
    let hole: String
    if let strokes = entry.score?.strokes {
      hole = String(localized: "Hole \(label) · \(strokes) strokes")
    } else {
      hole = String(localized: "Hole \(label) · picked up")
    }
    return hole + "\n" + String(localized: "The round on your iPhone was finished or deleted.")
  }
}

extension Array {
  subscript(safe index: Int) -> Element? { indices.contains(index) ? self[index] : nil }
}
