import Foundation
import SwiftUI
import WidgetKit

/// The watch app's state: what the phone last said, with the watch's own
/// entries on top, and the outbox that carries them to the phone.
@MainActor
final class WatchStore: ObservableObject {
  /// Nil until the phone's first context arrives ("Verbinden met je iPhone…").
  @Published private(set) var phone: PhoneState?
  /// When the phone read that round: orders it against "saved" answers.
  private var phoneRev: Double?
  /// When the phone sent what is shown: an older context is dropped.
  private var phoneSentAt: Double?
  @Published private(set) var reachable = false
  /// In the outbox: entered here, not yet saved by the phone.
  @Published private(set) var pending: [Outbox.Entry] = []
  /// A score the phone refused: its round was finished or deleted.
  @Published var refused: Outbox.Entry?

  /// Saved by the phone but not yet back in its context: still shown.
  private var confirmed: [ConfirmedEntry] = []
  private let outbox: Outbox
  private var link: PhoneLink?
  private var retryTimer: Timer?
  /// Kept across launches: a background wake reloads the watch face only for
  /// a change, as the system limits reloads.
  private var lastComplication = ComplicationStore.read()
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
    guard PhoneState.isNewer(context, than: phoneSentAt), let next = PhoneState.read(context)
    else { return }
    phoneSentAt = PhoneState.sentAt(context) ?? phoneSentAt
    let previousHole: Int? = {
      if case .playing(let r) = phone { return r.holeIndex }
      return nil
    }()
    phone = next
    phoneRev = PhoneState.revision(context)
    // A context read before a save can land after its "saved" answer: a
    // saved entry stays until a context read after the save arrives.
    confirmed = ConfirmedEntry.remaining(confirmed, after: next, rev: phoneRev)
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
      // Asked before each send: a sign-out while one is out stops the rest.
      let outcome = await outbox.flush(when: { [weak self] in
        guard let self else { return false }
        return Outbox.sends(phone: await self.phone)
      }) { entry in
        let message = SendableMessage(value: entry.message)
        return try await link.send(message.value)
      }
      confirmed = ConfirmedEntry.adding(
        outcome.saved, revs: outcome.revs, to: confirmed, phone: phone, phoneRev: phoneRev)
      if let refused = outcome.rejected.last(where: { $0.kind == .score }) {
        self.refused = refused
        Haptics.failed()
      }
      await refreshPending()
      scheduleRetry(Outbox.resends(remaining: outcome.remaining, phone: phone))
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
    // Just launched, perhaps in the background: the watch face keeps what it
    // shows until the phone's round is read.
    guard phone != nil else { return }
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

  static func read() -> ComplicationSnapshot? {
    guard let suiteName, let data = UserDefaults(suiteName: suiteName)?.data(forKey: key)
    else { return nil }
    return try? JSONDecoder().decode(ComplicationSnapshot.self, from: data)
  }

  static func write(_ snapshot: ComplicationSnapshot) {
    guard let suiteName, let defaults = UserDefaults(suiteName: suiteName),
      let data = try? JSONEncoder().encode(snapshot)
    else { return }
    defaults.set(data, forKey: key)
  }
}
