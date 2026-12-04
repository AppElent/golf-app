import SwiftUI

/// Design decision 6: watchOS is always dark. Rows `#1a2c23`, Center
/// distance in course yellow (`course.target`), green only for Crown focus
/// and Save, the primary action a yellow pill.
enum Theme {
  static let background = Color.black
  static let row = Color(red: 0x1a / 255, green: 0x2c / 255, blue: 0x23 / 255)
  static let text = Color(red: 0xf1 / 255, green: 0xf5 / 255, blue: 0xf0 / 255)
  static let muted = Color(red: 0x9a / 255, green: 0xa5 / 255, blue: 0x9e / 255)
  static let yellow = Color(red: 0xff / 255, green: 0xd6 / 255, blue: 0x0a / 255)
  static let green = Color(red: 0x3f / 255, green: 0xbf / 255, blue: 0x7a / 255)
  static let onYellow = Color(red: 0x1d / 255, green: 0x16 / 255, blue: 0x08 / 255)
  static let error = Color(red: 0xff / 255, green: 0x45 / 255, blue: 0x3a / 255)

  /// Rows at least 44 pt, buttons at least 40 pt.
  static let rowHeight: CGFloat = 44
}

extension View {
  /// Monospaced digits in the system font, as every number on the watch.
  func numbers(_ size: CGFloat, _ weight: Font.Weight = .regular) -> some View {
    font(.system(size: size, weight: weight).monospacedDigit())
  }
}
