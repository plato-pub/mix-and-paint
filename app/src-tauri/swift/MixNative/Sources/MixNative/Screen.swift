// The page draws under the status bar and the home indicator itself (it reads the safe-area insets), so the web view must not
// add its own insets, bounce, or show a white backing behind the page.
#if canImport(UIKit)
import UIKit
import WebKit

private func fill(_ view: UIView) {
  if let web = view as? WKWebView {
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.scrollView.bounces = false
    web.isOpaque = false
    web.backgroundColor = .clear
    web.scrollView.backgroundColor = .clear
    web.scrollView.contentInset = .zero
    if let host = web.superview, web.frame != host.bounds { web.translatesAutoresizingMaskIntoConstraints = true; web.autoresizingMask = [.flexibleWidth, .flexibleHeight]; web.frame = host.bounds }
    web.setNeedsLayout()
  }
  view.subviews.forEach(fill)
}

@_cdecl("mix_edge_to_edge")
public func mixEdgeToEdge() {
  // Now, and again shortly after: the web view can be attached a moment after the page first runs.
  for delay in [0, 0.05, 0.15, 0.3, 1.0] {
    DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
      let scenes = UIApplication.shared.connectedScenes.flatMap { ($0 as? UIWindowScene)?.windows ?? [] }
      for window in Set(scenes + UIApplication.shared.windows) {
        window.backgroundColor = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.075, green: 0.082, blue: 0.078, alpha: 1) : UIColor(red: 0.965, green: 0.957, blue: 0.937, alpha: 1) }
        fill(window)
      }
    }
  }
}

/// Keeps the screen from locking (the self-test runs for minutes with nobody touching the phone).
@_cdecl("mix_keep_awake")
public func mixKeepAwake() { DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = true } }
#else
@_cdecl("mix_edge_to_edge")
public func mixEdgeToEdge() {}
@_cdecl("mix_keep_awake")
public func mixKeepAwake() {}
#endif
