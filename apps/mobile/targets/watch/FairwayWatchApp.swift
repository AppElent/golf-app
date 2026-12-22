import SwiftUI

/// Fairway on the Apple Watch (APP-1106, `designs/watch/play_final.md`): a
/// companion of the iPhone app that follows the round being played there and
/// enters the owner's strokes and putts. It talks only to the phone.
@main
struct FairwayWatchApp: App {
  @StateObject private var store: WatchStore
  private let link: PhoneLink

  init() {
    let store = WatchStore()
    _store = StateObject(wrappedValue: store)
    link = PhoneLink(
      receive: { [weak store] context in store?.receive(context) },
      reachabilityChanged: { [weak store] reachable in store?.reachabilityChanged(reachable) })
    #if DEBUG
      if let score = UserDefaults.standard.string(forKey: "FairwayWatchScore")?
        .split(separator: ",").compactMap({ Int($0) }), score.count == 2
      {
        store.debugScore = (score[0], score[1])
      }
    #endif
    store.connect(link)
    link.activate()
    #if DEBUG
      // Simulator only: `simctl launch … -FairwayWatchContext <base64 json>`
      // hands the watch a context as the phone would
      // (docs/runbooks/mobile.md, "Fairway Watch"). Compiled out of Release.
      if let encoded = UserDefaults.standard.string(forKey: "FairwayWatchContext"),
        let json = Data(base64Encoded: encoded),
        let context = try? JSONSerialization.jsonObject(with: json) as? [String: Any]
      {
        store.receive(context)
      }
    #endif
  }

  var body: some Scene {
    WindowGroup {
      RootView()
        .environmentObject(store)
        .preferredColorScheme(.dark)
    }
    // A complication transfer from the phone woke the app (APP-1202).
    .backgroundTask(.watchConnectivity) { [link] in await link.receivePending() }
  }
}
