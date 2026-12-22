import UIKit

// The app limits its own text to the sizes its layouts hold (`text-scale.ts`),
// but UIKit's controls read the system setting themselves: at the largest
// accessibility sizes the navigation bar's search field grew to three times
// its height. Every window stops at XXL, 1.235x, the closest step to the 1.2x
// the app's own control labels stop at.
//
// It is a trait override because a window ignores its own
// `maximumContentSizeCategory`. Overrides arrived in iOS 17; before that the
// system's controls keep their full range.
enum SystemTextSizeLimit {
  private static let largest = UIContentSizeCategory.extraExtraLarge
  private static var observers: [NSObjectProtocol] = []

  static func install() {
    guard #available(iOS 17.0, *), observers.isEmpty else { return }
    let center = NotificationCenter.default
    observers = [
      center.addObserver(
        forName: UIWindow.didBecomeVisibleNotification, object: nil, queue: nil
      ) { note in
        if let window = note.object as? UIWindow { limit(window) }
      },
      center.addObserver(
        forName: UIContentSizeCategory.didChangeNotification, object: nil, queue: nil
      ) { _ in
        for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
          scene.windows.forEach(limit)
        }
      },
    ]
  }

  @available(iOS 17.0, *)
  private static func limit(_ window: UIWindow) {
    if UIApplication.shared.preferredContentSizeCategory > largest {
      window.traitOverrides.preferredContentSizeCategory = largest
    } else {
      window.traitOverrides.remove(UITraitPreferredContentSizeCategory.self)
    }
  }
}
