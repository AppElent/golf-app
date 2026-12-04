import SwiftUI

/// No round on the phone: nothing to do here.
struct NoRoundView: View {
  var body: some View {
    VStack(spacing: 8) {
      Image(systemName: "flag.fill")
        .font(.title2)
        .foregroundStyle(Theme.green)
      Text("No round in progress")
        .font(.headline)
        .foregroundStyle(Theme.text)
      Text("Start a round on your iPhone. Your watch follows.")
        .font(.footnote)
        .foregroundStyle(Theme.muted)
    }
    .multilineTextAlignment(.center)
    .padding(.horizontal, 4)
  }
}

/// Until the phone's first context arrives.
struct LoadingView: View {
  var body: some View {
    VStack(spacing: 10) {
      ProgressView()
      Text("Connecting to your iPhone…")
        .font(.footnote)
        .foregroundStyle(Theme.muted)
        .multilineTextAlignment(.center)
    }
  }
}

/// Stays until the app closes (design: Round finished).
struct RoundFinishedView: View {
  let round: WatchRound

  var body: some View {
    let totals = RoundTotals(round.holes)
    ScrollView {
      VStack(spacing: 6) {
        Text(round.course)
          .font(.footnote)
          .foregroundStyle(Theme.muted)
          .lineLimit(2)
        Text(RoundMath.formatVsPar(totals.toPar))
          .numbers(52, .heavy)
          .foregroundStyle(Theme.text)
        Text(summary(totals))
          .numbers(15)
          .foregroundStyle(Theme.text)
          .multilineTextAlignment(.center)
        Text("Finished on your iPhone.")
          .font(.footnote)
          .foregroundStyle(Theme.muted)
      }
      .frame(maxWidth: .infinity)
    }
    .navigationTitle(Text("Round finished"))
  }

  private func summary(_ totals: RoundTotals) -> String {
    var parts = [String(localized: "\(totals.strokes) strokes")]
    if round.stableford { parts.append(String(localized: "\(totals.points) pt")) }
    parts.append(String(localized: "\(totals.putts) putts"))
    return parts.joined(separator: " · ")
  }
}
