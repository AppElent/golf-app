import Foundation
import WatchConnectivity

/// The watch's end of WatchConnectivity. The phone sends the round as its
/// application context (`modules/watch-connectivity`), which the system
/// delivers even when this app was not running, and as a complication transfer,
/// which wakes this app in the background (APP-1202); the watch sends each
/// outbox entry as a message and waits for the phone's answer.
final class PhoneLink: NSObject, WCSessionDelegate, @unchecked Sendable {
  struct Unreachable: Error {}

  private let receive: @MainActor ([String: Any]) -> Void
  private let reachabilityChanged: @MainActor (Bool) -> Void
  private let lock = NSLock()
  /// Contexts handed to the main actor that the store has not read yet.
  private var delivering = 0

  init(
    receive: @escaping @MainActor ([String: Any]) -> Void,
    reachabilityChanged: @escaping @MainActor (Bool) -> Void
  ) {
    self.receive = receive
    self.reachabilityChanged = reachabilityChanged
    super.init()
  }

  func activate() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  var isReachable: Bool { WCSession.isSupported() && WCSession.default.isReachable }

  /// Longer than the phone's own 20 s "retry" answer
  /// (`WatchConnectivityModule.swift`, `replyTimeout`).
  static let replyTimeout: Duration = .seconds(30)

  /// Sends one entry and waits for the phone's answer; throws while the
  /// phone is out of reach or the message fails, so the entry stays in the
  /// outbox. A phone process that
  /// dies between receiving and answering (iOS wakes the app in the
  /// background for a message, then may end it) calls neither handler for
  /// minutes, so the wait ends after `replyTimeout`: the entry stays in the
  /// outbox and goes again on the next flush.
  func send(_ message: [String: Any]) async throws -> Outbox.Answer {
    let session = WCSession.default
    guard session.activationState == .activated, session.isReachable else { throw Unreachable() }
    return try await withCheckedThrowingContinuation { continuation in
      let once = ResumeOnce(continuation)
      session.sendMessage(
        message,
        replyHandler: { reply in
          let result = (reply["result"] as? String).flatMap(Outbox.Reply.init(rawValue:)) ?? .retry
          once.resume(with: .success(Outbox.Answer(result, rev: PhoneState.number(reply["rev"]))))
        },
        errorHandler: { error in once.resume(with: .failure(error)) })
      Task {
        try? await Task.sleep(for: Self.replyTimeout)
        once.resume(with: .failure(Unreachable()))
      }
    }
  }

  /// The last complication transfer. The system keeps only the application
  /// context for the next launch, and that can be the older of the two.
  private static let transferKey = "lastTransfer"

  /// Runs while the system has woken the app for WatchConnectivity content:
  /// returns once the session delivered everything, or after `limit`.
  func receivePending(limit: Duration = .seconds(10)) async {
    guard WCSession.isSupported() else { return }
    let session = WCSession.default
    let end = ContinuousClock.now + limit
    repeat {
      do { try await Task.sleep(for: .milliseconds(200)) } catch { return }
      if session.activationState == .activated, !session.hasContentPending,
        lock.withLock({ delivering == 0 })
      {
        return
      }
    } while ContinuousClock.now < end
  }

  private func deliver(_ context: [String: Any]) {
    guard !context.isEmpty else { return }
    let receive = self.receive
    let sendable = SendableContext(value: context)
    lock.withLock { delivering += 1 }
    Task { @MainActor in
      receive(sendable.value)
      lock.withLock { delivering -= 1 }
    }
  }

  private func reachability(_ session: WCSession) {
    let reachable = session.isReachable
    let changed = self.reachabilityChanged
    Task { @MainActor in changed(reachable) }
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    if let error { NSLog("[watch] activation failed: \(error.localizedDescription)") }
    // A context that arrived while the app was closed.
    if state == .activated {
      let context = session.receivedApplicationContext
      dropTransfer(olderThan: context)
      deliver(UserDefaults.standard.dictionary(forKey: Self.transferKey) ?? context)
    }
    reachability(session)
  }

  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
    dropTransfer(olderThan: applicationContext)
    deliver(applicationContext)
  }

  /// Once the application context caught up, the saved transfer goes: after a
  /// sign-out no round stays on the watch.
  private func dropTransfer(olderThan context: [String: Any]) {
    guard let transfer = UserDefaults.standard.dictionary(forKey: Self.transferKey),
      !PhoneState.isNewer(transfer, than: PhoneState.sentAt(context))
    else { return }
    UserDefaults.standard.removeObject(forKey: Self.transferKey)
  }

  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
    let saved = UserDefaults.standard.dictionary(forKey: Self.transferKey) ?? [:]
    if PhoneState.isNewer(userInfo, than: PhoneState.sentAt(saved)) {
      UserDefaults.standard.set(userInfo, forKey: Self.transferKey)
    }
    deliver(userInfo)
  }

  func sessionReachabilityDidChange(_ session: WCSession) { reachability(session) }
}

/// A property-list dictionary handed to the main actor once.
private struct SendableContext: @unchecked Sendable { let value: [String: Any] }

/// Resumes a continuation the first time only: the phone's answer, its error
/// and the timeout race.
private final class ResumeOnce: @unchecked Sendable {
  private let lock = NSLock()
  private var continuation: CheckedContinuation<Outbox.Answer, Error>?

  init(_ continuation: CheckedContinuation<Outbox.Answer, Error>) {
    self.continuation = continuation
  }

  func resume(with result: Result<Outbox.Answer, Error>) {
    lock.lock()
    let pending = continuation
    continuation = nil
    lock.unlock()
    pending?.resume(with: result)
  }
}
