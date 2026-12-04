import Foundation
import SwiftUI
import WidgetKit

/// The watch app's state: what the phone last said, with the watch's own
/// entries on top, and the outbox that carries them to the phone.
@MainActor
final class WatchStore: ObservableObject {
  /// Nil until the phone's first context arrives ("Verbinden met je iPhone…").
  @Published private(set) var phone: PhoneState?
  @Published private(set) var reachable = false
  /// In the outbox: entered here, not yet saved by the phone.
  @Published private(set) var pending: [Outbox.Entry] = []
  /// A score the phone refused: its round was finished or deleted.
  @Published var refused: Outbox.Entry?

  /// Saved by the phone but not yet back in its context: still shown.
  private var confirmed: [ConfirmedEntry] = [] {
    didSet { scheduleConfirmedExpiry() }
  }
  private let outbox: Outbox
  private var link: PhoneLink?
  private var retryTimer: Timer?
  private var confirmedTimer: Timer?
  private var lastComplication: ComplicationSnapshot?
  #if DEBUG
    /// Simulator only (`-FairwayWatchScore "5,2"`): saves strokes and putts on
    /// the phone's current hole once its round arrives, as the score entry
    /// would. The watch simulator takes no scripted taps.
    var debugScore: (strokes: Int, putts: Int)?
  #endif

  init(directory: URL = WatchStore.defaultDirectory) {
    outbox = Outbox(file: directory.appendingPathComponent("outbox.json"))
    // What waited on disk goes as soon as it is loaded: the phone's first
    // context and reachability may come before it and find nothing to send.
    Task {
      await refreshPending()
      flush()
    }
  }

  nonisolated static var defaultDirectory: URL {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("FairwayWatch", isDirectory: true)
  }

  func connect(_ link: PhoneLink) {
    self.link = link
    reachable = link.isReachable
  }

  /// The round as shown: the phone's, with the watch's entries applied.
  var round: WatchRound? {
    switch phone {
    case .playing(let r), .finished(let r): return r.applying(confirmed.map(\.entry) + pending)
    default: return nil
    }
  }

  func pendingEntry(holeIndex: Int) -> Outbox.Entry? {
    guard let id = round?.id else { return nil }
    return pending.last { $0.kind == .score && $0.roundId == id && $0.holeIndex == holeIndex }
  }

  var pendingScores: Int { pending.filter { $0.kind == .score }.count }

  // MARK: - From the phone

  func receive(_ context: [String: Any]) {
    guard let next = PhoneState.read(context) else { return }
    let previousHole: Int? = {
      if case .playing(let r) = phone { return r.holeIndex }
      return nil
    }()
    phone = next
    // A context sent before a save can land after its "saved" answer: a
    // saved entry stays until a context shows it.
    confirmed = ConfirmedEntry.remaining(confirmed, after: next, now: Date())
    if case .playing(let r) = next, let previousHole, previousHole != r.holeIndex {
      Haptics.holeChanged()
    }
    updateComplication()
    #if DEBUG
      if let score = debugScore, case .playing(let r) = next, let hole = r.hole {
        debugScore = nil
        var draft = ScoreDraft(hole: hole)
        draft.strokes = score.strokes
        draft.putts = score.putts
        draft.puttsTouched = true
        save(draft, roundId: r.id, holeIndex: r.holeIndex)
      }
    #endif
    flush()
  }

  func reachabilityChanged(_ reachable: Bool) {
    self.reachable = reachable
    if reachable { flush() }
  }

  // MARK: - To the phone

  /// Saves for the round the sheet was opened on; the phone refuses it when
  /// that round is no longer the one being played.
  func save(_ draft: ScoreDraft, roundId: String, holeIndex: Int) {
    Task {
      do {
        try await outbox.enqueueScore(roundId: roundId, holeIndex: holeIndex, score: draft.entry)
        Haptics.saved()
      } catch {
        Haptics.failed()
      }
      await refreshPending()
      flush()
    }
  }

  func goTo(holeIndex: Int) {
    guard let roundId = round?.id else { return }
    Task {
      _ = try? await outbox.enqueueHole(roundId: roundId, holeIndex: holeIndex)
      await refreshPending()
      flush()
    }
  }

  func flush() {
    // No round on the phone (signed out): entries wait on disk until one
    // arrives, and nothing is sent every 30 s meanwhile.
    guard Outbox.sends(phone: phone) else {
      scheduleRetry(false)
      return
    }
    guard let link, !pending.isEmpty || retryTimer != nil else { return }
    Task {
      let outcome = await outbox.flush { entry in
        let message = SendableMessage(value: entry.message)
        return try await link.send(message.value)
      }
      let savedAt = Date()
      confirmed.append(contentsOf: outcome.saved.map { ConfirmedEntry(entry: $0, at: savedAt) })
      if let refused = outcome.rejected.last(where: { $0.kind == .score }) {
        self.refused = refused
        Haptics.failed()
      }
      await refreshPending()
      scheduleRetry(Outbox.resends(remaining: outcome.remaining, phone: phone))
    }
  }

  /// A saved entry the phone's context never showed goes after the grace:
  /// the phone's newer value for that hole is then shown.
  private func scheduleConfirmedExpiry() {
    confirmedTimer?.invalidate()
    confirmedTimer = nil
    guard let oldest = confirmed.map(\.at).min() else { return }
    let wait = max(0, oldest.addingTimeInterval(ConfirmedEntry.grace).timeIntervalSinceNow)
    confirmedTimer = Timer.scheduledTimer(withTimeInterval: wait, repeats: false) { [weak self] _ in
      Task { @MainActor in
        guard let self else { return }
        // `round` reads `confirmed`, which is not published itself.
        self.objectWillChange.send()
        self.confirmed = ConfirmedEntry.remaining(self.confirmed, after: self.phone, now: Date())
        self.updateComplication()
      }
    }
  }

  /// While entries wait, try again now and then: a "retry" answer or a lost
  /// message does not change reachability.
  private func scheduleRetry(_ needed: Bool) {
    retryTimer?.invalidate()
    retryTimer = nil
    guard needed else { return }
    retryTimer = Timer.scheduledTimer(withTimeInterval: 30, repeats: false) { [weak self] _ in
      Task { @MainActor in
        self?.retryTimer = nil
        self?.flush()
      }
    }
  }

  private func refreshPending() async {
    pending = await outbox.pending
    updateComplication()
  }

  // MARK: - Complications

  private func updateComplication() {
    let snapshot: ComplicationSnapshot = {
      if case .playing = phone { return ComplicationSnapshot(round: round) }
      return .none
    }()
    guard snapshot != lastComplication else { return }
    lastComplication = snapshot
    ComplicationStore.write(snapshot)
    WidgetCenter.shared.reloadAllTimelines()
  }
}

/// A property-list message handed to WatchConnectivity.
private struct SendableMessage: @unchecked Sendable { let value: [String: Any] }

/// The app group the watch app shares with its complications:
/// `group.<phone app bundle ID>`, as the phone app's widgets.
enum ComplicationStore {
  static let key = "complication"

  static var suiteName: String? {
    guard let id = Bundle.main.bundleIdentifier, let range = id.range(of: ".watchkitapp") else {
      return nil
    }
    return "group." + id[..<range.lowerBound]
  }

  static func write(_ snapshot: ComplicationSnapshot) {
    guard let suiteName, let defaults = UserDefaults(suiteName: suiteName),
      let data = try? JSONEncoder().encode(snapshot)
    else { return }
    defaults.set(data, forKey: key)
  }
}
