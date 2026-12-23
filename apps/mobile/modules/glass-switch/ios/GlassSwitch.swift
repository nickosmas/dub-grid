import UIKit

/// UIKit's segmented control in the app's colors. Only UIKit's own thumb bends
/// the labels under it as it slides: the public glass effects don't.
final class GlassSwitch: UISegmentedControl {
  var labelFont = UIFont.systemFont(ofSize: 15, weight: .semibold) { didSet { applyLabels() } }
  var idleColor = UIColor.white { didSet { applyLabels() } }
  var chosenColor = UIColor.black { didSet { applyLabels() } }

  /// The thumb is clear glass while it is held or slides, so the label under it
  /// lies on the sky: the ink meant for a solid thumb was lost there.
  private var isGlass = false { didSet { if isGlass != oldValue { applyLabels() } } }
  private var settle: DispatchWorkItem?

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    settle?.cancel()
    isGlass = true
    super.touchesBegan(touches, with: event)
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    super.touchesEnded(touches, with: event)
    turnSolid()
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    super.touchesCancelled(touches, with: event)
    turnSolid()
  }

  private func turnSolid() {
    let work = DispatchWorkItem { [weak self] in self?.isGlass = false }
    settle = work
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.3, execute: work)
  }

  func setOptions(_ labels: [String]) {
    let current = (0..<numberOfSegments).map { titleForSegment(at: $0) }
    guard current != labels else { return }
    let selected = selectedSegmentIndex
    removeAllSegments()
    for (index, label) in labels.enumerated() {
      insertSegment(withTitle: label, at: index, animated: false)
    }
    selectedSegmentIndex = selected < labels.count ? selected : UISegmentedControl.noSegment
  }

  private func applyLabels() {
    setTitleTextAttributes([.font: labelFont, .foregroundColor: idleColor], for: .normal)
    let chosen = isGlass ? idleColor : chosenColor
    setTitleTextAttributes([.font: labelFont, .foregroundColor: chosen], for: .selected)
  }
}
