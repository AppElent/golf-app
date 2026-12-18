// The phone half of Fairway Watch (APP-1106). The watch syncs only through
// the phone (no Convex access of its own, design decision 2):
//
// - The round goes to the watch as WatchConnectivity's application context,
//   which the system delivers later when the watch app is not running. When
//   the hole, the score or the round state changes and a Fairway complication
//   is on the watch face, the same context also goes as a complication
//   transfer, which wakes the watch app (APP-1202, `ComplicationTransfer.swift`).
// - The watch sends each score from its outbox as a message with a reply. The
//   module hands it to JavaScript, which saves it through Convex and answers
//   with `reply(id, result)`. A message that no JavaScript takes in time is
//   answered "retry", so the watch keeps it in its outbox.
//
// A local module, not a community package: it is a few calls and an event.

import ExpoModulesCore
import WatchConnectivity

public class WatchConnectivityModule: Module {
  private lazy var link = WatchLink(
    onState: { [weak self] state in self?.sendEvent("onStateChange", state) },
    onMessage: { [weak self] id, message in
      self?.sendEvent("onMessage", ["id": id, "message": message])
    })

  public func definition() -> ModuleDefinition {
    Name("FairwayWatchConnectivity")

    Events("onStateChange", "onMessage")

    OnCreate { self.link.activate() }

    OnStartObserving("onMessage") { self.link.setListening(true) }
    OnStopObserving("onMessage") { self.link.setListening(false) }

    /// Sets the round the watch should show. Resolves "sent", or "queued"
    /// while the session is not active, no watch is paired or the watch app
    /// is not installed; a queued context goes out by itself when that changes.
    AsyncFunction("updateContext") { (context: [String: Any]) -> String in
      try self.link.update(context)
    }

    /// Answers the watch message `id` ("saved", "rejected" or "retry"). A
    /// "saved" answer carries `rev`, the phone's context revision once the
    /// save resolved: the watch orders it against the contexts by it.
    Function("reply") { (id: String, result: String, rev: Double?) in
      self.link.reply(id, result: result, rev: rev)
    }

    Function("getState") { () -> [String: Any] in
      self.link.state()
    }
  }
}

final class WatchLink: NSObject, WCSessionDelegate {
  /// How long a watch message waits for JavaScript before it is answered
  /// "retry". WatchConnectivity times a reply out on the watch after a while.
  static let replyTimeout: TimeInterval = 20

  /// The key of the last complication transfer; kept across launches, so a
  /// relaunch spends no budget on what the watch face already shows.
  private static let transferKey = "fairway.watch.complicationTransfer"

  private let lock = NSLock()
  private var current: [String: Any]?
  private var needsSend = false
  private var lastError: String?
  private var listening = false
  private var replies: [String: ([String: Any]) -> Void] = [:]
  /// Messages that arrived while no JavaScript listened: emitted once it does.
  private var waiting: [(String, [String: Any])] = []
  private let onState: ([String: Any]) -> Void
  private let onMessage: (String, [String: Any]) -> Void

  init(
    onState: @escaping ([String: Any]) -> Void,
    onMessage: @escaping (String, [String: Any]) -> Void
  ) {
    self.onState = onState
    self.onMessage = onMessage
    super.init()
  }

  func activate() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func update(_ context: [String: Any]) throws -> String {
    guard WCSession.isSupported() else {
      throw Exception(name: "WatchUnsupported", description: "WatchConnectivity is not supported on this device")
    }
    lock.lock()
    current = context
    needsSend = true
    lock.unlock()
    let result = try send()
    emitState()
    return result
  }

  @discardableResult
  private func send() throws -> String {
    let session = WCSession.default
    lock.lock()
    defer { lock.unlock() }
    guard needsSend, var context = current else { return "sent" }
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else {
      return "queued"
    }
    // The system drops a context equal to the last one; a resend for a new
    // watch must not be.
    // The watch keeps the newest by this stamp (`PhoneState.sentAt`).
    context["sentAt"] = ComplicationTransfer.stamp(
      now: Date().timeIntervalSince1970,
      after: session.applicationContext["sentAt"] as? Double)
    do {
      try session.updateApplicationContext(context)
      needsSend = false
      lastError = nil
      transferToComplication(context, session)
      return "sent"
    } catch let error as WCError where Self.waits(error.code) {
      return "queued"
    } catch {
      lastError = error.localizedDescription
      throw Exception(name: "WatchContextFailed", description: error.localizedDescription)
    }
  }

  /// Called with the lock held, after `context` went as application context:
  /// without budget or a complication, that is all the watch gets.
  private func transferToComplication(_ context: [String: Any], _ session: WCSession) {
    let defaults = UserDefaults.standard
    let key = ComplicationTransfer.key(context)
    guard
      ComplicationTransfer.shouldSend(
        key: key, last: defaults.string(forKey: Self.transferKey),
        enabled: session.isComplicationEnabled,
        remaining: session.remainingComplicationUserInfoTransfers)
    else { return }
    // Only the newest matters: one still waiting would arrive after it.
    for transfer in session.outstandingUserInfoTransfers { transfer.cancel() }
    session.transferCurrentComplicationUserInfo(context)
    defaults.set(key, forKey: Self.transferKey)
  }

  private static func waits(_ code: WCError.Code) -> Bool {
    [.sessionNotActivated, .deviceNotPaired, .watchAppNotInstalled, .sessionInactive].contains(code)
  }

  private func retry() {
    do {
      try send()
    } catch {
      NSLog("[watch-connectivity] resend failed: \(error.localizedDescription)")
    }
    emitState()
  }

  func setListening(_ on: Bool) {
    lock.lock()
    listening = on
    let flush = on ? waiting : []
    if on { waiting = [] }
    lock.unlock()
    for (id, message) in flush { onMessage(id, message) }
  }

  func reply(_ id: String, result: String, rev: Double? = nil) {
    lock.lock()
    let handler = replies.removeValue(forKey: id)
    lock.unlock()
    var answer: [String: Any] = ["result": result]
    if let rev { answer["rev"] = rev }
    handler?(answer)
  }

  func state() -> [String: Any] {
    guard WCSession.isSupported() else { return ["supported": false] }
    let session = WCSession.default
    lock.lock()
    defer { lock.unlock() }
    var state: [String: Any] = [
      "supported": true,
      "activated": session.activationState == .activated,
      "paired": session.isPaired,
      "watchAppInstalled": session.isWatchAppInstalled,
      "reachable": session.isReachable,
      "pending": needsSend && current != nil,
    ]
    if let lastError { state["lastError"] = lastError }
    return state
  }

  private func emitState() { onState(state()) }

  // MARK: - WCSessionDelegate

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    if let error {
      lock.lock()
      lastError = error.localizedDescription
      lock.unlock()
    }
    retry()
  }

  func session(
    _ session: WCSession, didReceiveMessage message: [String: Any],
    replyHandler: @escaping ([String: Any]) -> Void
  ) {
    let id = UUID().uuidString
    lock.lock()
    replies[id] = replyHandler
    let deliver = listening
    if !deliver { waiting.append((id, message)) }
    lock.unlock()
    if deliver { onMessage(id, message) }
    DispatchQueue.main.asyncAfter(deadline: .now() + Self.replyTimeout) { [weak self] in
      guard let self else { return }
      self.lock.lock()
      self.waiting.removeAll { $0.0 == id }
      self.lock.unlock()
      self.reply(id, result: "retry")
    }
  }

  /// A message without a reply handler is never sent by the watch app.
  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {}

  func session(
    _ session: WCSession, didFinish userInfoTransfer: WCSessionUserInfoTransfer, error: Error?
  ) {
    guard let error else { return }
    NSLog("[watch-connectivity] complication transfer failed: \(error.localizedDescription)")
    lock.lock()
    defer { lock.unlock() }
    // The next context tries again, unless a newer transfer replaced this one.
    let key = ComplicationTransfer.key(userInfoTransfer.userInfo)
    if UserDefaults.standard.string(forKey: Self.transferKey) == key {
      UserDefaults.standard.removeObject(forKey: Self.transferKey)
    }
  }

  func sessionReachabilityDidChange(_ session: WCSession) { emitState() }

  func sessionWatchStateDidChange(_ session: WCSession) {
    lock.lock()
    // A reinstalled watch app starts with no context: send it again.
    if session.isWatchAppInstalled {
      if current != nil { needsSend = true }
    } else {
      UserDefaults.standard.removeObject(forKey: Self.transferKey)
    }
    lock.unlock()
    retry()
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}

  func sessionDidDeactivate(_ session: WCSession) {
    // The person switched watches: the new one needs the round too.
    lock.lock()
    UserDefaults.standard.removeObject(forKey: Self.transferKey)
    if current != nil { needsSend = true }
    lock.unlock()
    WCSession.default.activate()
  }
}
