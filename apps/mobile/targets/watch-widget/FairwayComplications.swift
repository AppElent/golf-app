import SwiftUI
import WidgetKit

/// Design decision 6 colours, as the watch app's `Theme`.
private enum Palette {
  static let yellow = Color(red: 0xff / 255, green: 0xd6 / 255, blue: 0x0a / 255)
  static let green = Color(red: 0x3f / 255, green: 0xbf / 255, blue: 0x7a / 255)
}

struct SnapshotEntry: TimelineEntry {
  let date: Date
  let snapshot: ComplicationSnapshot
}

/// One entry, now: the watch app reloads the timelines whenever its round
/// changes (`WatchStore.updateComplication`).
struct SnapshotProvider: TimelineProvider {
  func placeholder(in context: Context) -> SnapshotEntry {
    SnapshotEntry(date: .now, snapshot: .sample)
  }

  func getSnapshot(in context: Context, completion: @escaping (SnapshotEntry) -> Void) {
    completion(SnapshotEntry(date: .now, snapshot: context.isPreview ? .sample : .read()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<SnapshotEntry>) -> Void) {
    completion(Timeline(entries: [SnapshotEntry(date: .now, snapshot: .read())], policy: .never))
  }
}

/// Rectangular, inline and corner: hole and score.
struct RoundComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "round", provider: SnapshotProvider()) { entry in
      RoundView(snapshot: entry.snapshot)
        .containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName(Text("Round"))
    .description(Text("Current hole and score"))
    .supportedFamilies([.accessoryRectangular, .accessoryInline, .accessoryCorner])
  }
}

struct RoundView: View {
  @Environment(\.widgetFamily) private var family
  let snapshot: ComplicationSnapshot

  var body: some View {
    if !snapshot.playing {
      noRound
    } else {
      switch family {
      case .accessoryInline:
        Text(inline)
      case .accessoryCorner:
        Text("H\(snapshot.hole)")
          .font(.system(size: 20, weight: .semibold).monospacedDigit())
          .widgetLabel { Text(snapshot.score.isEmpty ? "Par \(snapshot.par)" : snapshot.score) }
      default:
        rectangular
      }
    }
  }

  private var inline: String {
    var parts = ["H\(snapshot.hole)"]
    if !snapshot.score.isEmpty { parts.append(snapshot.score) }
    if let center = snapshot.center { parts.append("\(center) \(snapshot.unit)") }
    return parts.joined(separator: " · ")
  }

  private var rectangular: some View {
    VStack(alignment: .leading, spacing: 2) {
      HStack {
        Text("Hole \(snapshot.hole) · Par \(snapshot.par)")
          .font(.headline)
          .widgetAccentable()
        Spacer(minLength: 4)
        Text(snapshot.score)
          .font(.headline.monospacedDigit())
      }
      if let center = snapshot.center {
        HStack(spacing: 6) {
          Text("F \(snapshot.front.map(String.init) ?? "–")")
          Text("C \(center)").foregroundStyle(Palette.yellow)
          Text("B \(snapshot.back.map(String.init) ?? "–")")
        }
        .font(.system(size: 15).monospacedDigit())
        if let plays = snapshot.playsLike {
          ViewThatFits(in: .vertical) {
            Text("plays \(plays)")
              .font(.caption2.monospacedDigit())
              .accessibilityLabel(Text("plays \(plays) \(snapshot.unit)"))
            Color.clear.frame(height: 0)
          }
        }
      }
    }
  }

  @ViewBuilder private var noRound: some View {
    switch family {
    case .accessoryInline:
      Label { Text("No round in progress") } icon: { Image(systemName: "flag.fill") }
    case .accessoryCorner:
      Image(systemName: "flag.fill")
        .font(.title3)
        .widgetLabel { Text("Fairway") }
    default:
      VStack(alignment: .leading) {
        Label { Text("Fairway") } icon: { Image(systemName: "flag.fill") }
          .font(.headline)
          .widgetAccentable()
        Text("No round in progress").font(.system(size: 15))
      }
    }
  }
}

/// Circular: the hole, with a ring of holes played.
struct HoleComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "hole", provider: SnapshotProvider()) { entry in
      let s = entry.snapshot
      Group {
        if s.playing {
          Gauge(value: Double(s.played), in: 0...Double(max(s.holeCount, 1))) {
            Text("H")
          } currentValueLabel: {
            Text(s.hole).monospacedDigit()
          }
          .gaugeStyle(.accessoryCircularCapacity)
          .tint(Palette.green)
        } else {
          FlagCircle()
        }
      }
      .containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName(Text("Hole"))
    .description(Text("Current hole and holes played"))
    .supportedFamilies([.accessoryCircular])
  }
}

/// Circular: the score against par.
struct ScoreComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "score", provider: SnapshotProvider()) { entry in
      let s = entry.snapshot
      Group {
        if s.playing {
          CircleLabel(caption: Text("SCORE"), value: Text(s.score.isEmpty ? "E" : s.score))
        } else {
          FlagCircle()
        }
      }
      .containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName(Text("Score"))
    .description(Text("Score against par"))
    .supportedFamilies([.accessoryCircular])
  }
}

/// Circular: the distance to the center of the green.
struct CenterComplication: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "center", provider: SnapshotProvider()) { entry in
      let s = entry.snapshot
      Group {
        if s.playing {
          CircleLabel(
            caption: Text("C"), value: Text(s.center.map(String.init) ?? "–"),
            tint: Palette.yellow)
        } else {
          FlagCircle()
        }
      }
      .containerBackground(.clear, for: .widget)
    }
    .configurationDisplayName(Text("Center"))
    .description(Text("Distance to the center of the green"))
    .supportedFamilies([.accessoryCircular])
  }
}

private struct CircleLabel: View {
  let caption: Text
  let value: Text
  var tint: Color? = nil

  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 0) {
        caption.font(.system(size: 10, weight: .semibold))
        value
          .font(.system(size: 18, weight: .semibold).monospacedDigit())
          .minimumScaleFactor(0.6)
          .foregroundStyle(tint ?? .primary)
          .widgetAccentable()
      }
    }
  }
}

private struct FlagCircle: View {
  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      Image(systemName: "flag.fill").font(.title3)
    }
  }
}

@main
struct FairwayComplications: WidgetBundle {
  var body: some Widget {
    RoundComplication()
    HoleComplication()
    ScoreComplication()
    CenterComplication()
  }
}
