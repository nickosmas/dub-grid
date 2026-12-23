import ExpoModulesCore
import UIKit

public class GlassSwitchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("GlassSwitch")

    View(GlassSwitchView.self) {
      Events("onSelect")

      Prop("labels") { (view: GlassSwitchView, labels: [String]) in
        view.labels = labels
      }
      Prop("selectedIndex") { (view: GlassSwitchView, index: Int) in
        view.selectedIndex = index
      }
      Prop("colorScheme") { (view: GlassSwitchView, scheme: String) in
        view.control.overrideUserInterfaceStyle = scheme == "dark" ? .dark : .light
      }
      Prop("thumbColor") { (view: GlassSwitchView, color: UIColor?) in
        view.control.selectedSegmentTintColor = color
      }
      Prop("idleColor") { (view: GlassSwitchView, color: UIColor) in
        view.control.idleColor = color
      }
      Prop("chosenColor") { (view: GlassSwitchView, color: UIColor) in
        view.control.chosenColor = color
      }
      Prop("fontFamily") { (view: GlassSwitchView, family: String) in
        view.fontFamily = family
      }
      Prop("fontSize") { (view: GlassSwitchView, size: Double) in
        view.fontSize = size
      }
      Prop("isEnabled") { (view: GlassSwitchView, isEnabled: Bool) in
        view.control.isEnabled = isEnabled
      }
      Prop("label") { (view: GlassSwitchView, label: String?) in
        view.control.accessibilityLabel = label
      }

      OnViewDidUpdateProps { (view: GlassSwitchView) in
        view.update()
      }
    }
  }
}

final class GlassSwitchView: ExpoView {
  let control = GlassSwitch()
  let onSelect = EventDispatcher()
  var labels: [String] = []
  var selectedIndex = UISegmentedControl.noSegment
  var fontFamily = ""
  var fontSize = 15.0
  private var shownIndex = UISegmentedControl.noSegment

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    control.addTarget(self, action: #selector(changed), for: .valueChanged)
    addSubview(control)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    control.frame = bounds
  }

  func update() {
    control.setOptions(labels)
    // The app's fonts register under aliases that only a family lookup knows.
    if let name = UIFont.fontNames(forFamilyName: fontFamily).first,
      let font = UIFont(name: name, size: fontSize), font != control.labelFont
    {
      control.labelFont = font
    }
    // Only a choice made elsewhere moves the thumb: the page can still be
    // catching up with the one just made here.
    guard selectedIndex != shownIndex else { return }
    shownIndex = selectedIndex
    if control.selectedSegmentIndex != selectedIndex {
      control.selectedSegmentIndex = selectedIndex
    }
  }

  @objc private func changed() {
    onSelect(["index": control.selectedSegmentIndex])
  }
}
