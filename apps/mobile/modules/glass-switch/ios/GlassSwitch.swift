import UIKit

/// UIKit's segmented control in the app's colors. Only UIKit's own thumb bends
/// the labels under it as it slides: the public glass effects don't.
final class GlassSwitch: UISegmentedControl {
  var labelFont = UIFont.systemFont(ofSize: 15, weight: .semibold) { didSet { applyLabels() } }
  var idleColor = UIColor.white { didSet { applyLabels() } }
  var chosenColor = UIColor.black { didSet { applyLabels() } }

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
    setTitleTextAttributes([.font: labelFont, .foregroundColor: chosenColor], for: .selected)
  }
}
