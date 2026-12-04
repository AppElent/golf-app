import SwiftUI

/// The round so far (design: Scorecard), a vertical page under the Hole
/// screen. Tapping a hole edits its score or moves the round to it.
struct ScorecardScreen: View {
  @EnvironmentObject private var store: WatchStore
  let round: WatchRound
  @State private var chosen: Int?
  @State private var editing: Int?

  var body: some View {
    let totals = RoundTotals(round.holes)
    List {
      if let standing = round.standing {
        VStack(alignment: .leading, spacing: 2) {
          Text(standing.title).font(.headline).foregroundStyle(Theme.text)
          if let sub = standing.sub {
            Text(sub).font(.footnote).foregroundStyle(Theme.muted)
          }
          Text("Score the flight on your iPhone.").font(.footnote).foregroundStyle(Theme.muted)
        }
        .listRowBackground(Theme.row.clipShape(RoundedRectangle(cornerRadius: 10)))
      }
      HStack(alignment: .firstTextBaseline) {
        Text(totals.scored == 0 ? "–" : RoundMath.formatVsPar(totals.toPar))
          .numbers(28, .heavy)
          .foregroundStyle(Theme.text)
        VStack(alignment: .leading, spacing: 0) {
          Text("\(totals.strokes) strokes · \(totals.played) holes")
            .numbers(13)
            .foregroundStyle(Theme.muted)
          if round.stableford {
            Text("\(totals.points) pt")
              .numbers(13, .semibold)
              .foregroundStyle(Theme.green)
          }
        }
      }
      .listRowBackground(Color.clear)
      row(hole: Text("HOLE"), par: Text("PAR"), strokes: Text("STR"), putts: Text("PT"))
        .font(.system(size: 11, weight: .semibold))
        .foregroundStyle(Theme.muted)
        .listRowBackground(Color.clear)
      ForEach(Array(round.holes.enumerated()), id: \.offset) { index, hole in
        Button {
          chosen = index
        } label: {
          row(
            hole: Text(hole.label), par: Text("\(hole.par)"),
            strokes: Text(hole.pickedUp ? "–" : hole.strokes.map(String.init) ?? ""),
            putts: Text(hole.pickedUp ? "" : hole.putts.map(String.init) ?? "")
          )
          .numbers(16)
          .foregroundStyle(Theme.text)
          .frame(minHeight: Theme.rowHeight)
        }
        .listRowBackground(
          RoundedRectangle(cornerRadius: 10)
            .fill(Theme.row)
            .overlay(
              RoundedRectangle(cornerRadius: 10)
                .stroke(index == round.holeIndex ? Theme.green : .clear, lineWidth: 2)))
      }
    }
    .navigationTitle(Text("Round"))
    .confirmationDialog(
      Text("Hole \(chosen.flatMap { round.holes[safe: $0]?.label } ?? "")"),
      isPresented: Binding(get: { chosen != nil }, set: { if !$0 { chosen = nil } }),
      presenting: chosen
    ) { index in
      Button("Score hole \(round.holes[safe: index]?.label ?? "")") { editing = index }
      if index != round.holeIndex {
        Button("Go to this hole") { store.goTo(holeIndex: index) }
      }
    }
    .sheet(item: Binding(get: { editing.map(EditedHole.init) }, set: { editing = $0?.id })) {
      ScoreEntrySheet(round: round, holeIndex: $0.id)
    }
  }

  private func row(hole: Text, par: Text, strokes: Text, putts: Text) -> some View {
    HStack {
      hole.frame(maxWidth: .infinity, alignment: .leading)
      par.frame(maxWidth: .infinity)
      strokes.frame(maxWidth: .infinity)
      putts.frame(maxWidth: .infinity)
    }
  }
}

private struct EditedHole: Identifiable {
  let id: Int
}
