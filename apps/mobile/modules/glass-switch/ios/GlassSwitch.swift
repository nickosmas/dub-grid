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
  private var turning: DispatchWorkItem?
  private var heldIndex = UISegmentedControl.noSegment
  private var heldX: CGFloat = 0

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    turn(glass: true, after: 0.08)
    heldIndex = selectedSegmentIndex
    heldX = touches.first?.location(in: self).x ?? 0
    super.touchesBegan(touches, with: event)
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    super.touchesEnded(touches, with: event)
    // A tap's thumb still has the way to slide, as glass; a dragged one is there.
    let moved = abs((touches.first?.location(in: self).x ?? heldX) - heldX) > 10
    let slides = !moved && selectedSegmentIndex != heldIndex
    if slides { isGlass = true }
    turn(glass: false, after: slides ? 0.24 : 0.07)
  }

  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    super.touchesCancelled(touches, with: event)
    turn(glass: false, after: 0.07)
  }

  /// UIKit fades the thumb between solid and glass and says nothing of it, so the
  /// label changes as the fade passes halfway; sooner or later, it blinks out.
  private func turn(glass: Bool, after delay: TimeInterval) {
    turning?.cancel()
    let work = DispatchWorkItem { [weak self] in self?.isGlass = glass }
    turning = work
    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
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
