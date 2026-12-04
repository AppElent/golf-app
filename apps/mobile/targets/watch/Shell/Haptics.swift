import WatchKit

/// Wrist taps: a saved score and a hole change from the phone.
enum Haptics {
  static func saved() { WKInterfaceDevice.current().play(.success) }
  static func holeChanged() { WKInterfaceDevice.current().play(.click) }
  static func failed() { WKInterfaceDevice.current().play(.failure) }
}
