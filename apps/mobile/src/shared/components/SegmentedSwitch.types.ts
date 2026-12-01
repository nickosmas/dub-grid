import type { StyleProp, ViewStyle } from "react-native";

export type SegmentedSwitchOption<Value extends string> = {
  value: Value;
  label: string;
};

/**
 * A switch between a few views of one screen. Each phone draws its own control:
 * SwiftUI's segmented picker on iOS and Material 3 segmented buttons on
 * Android. The base file draws `SegmentedControl` for web and tests.
 */
export type SegmentedSwitchProps<Value extends string> = {
  options: ReadonlyArray<SegmentedSwitchOption<Value>>;
  value: Value;
  onChange: (value: Value) => void;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
  /** iOS's control size, so controls side by side match in height; iOS only. */
  size?: "regular" | "large";
};

export type DropdownPickerProps<Value extends string> = SegmentedSwitchProps<Value> & {
  /** On Home's brand-blue top: the glass button takes the dark scheme, so its label is white. iOS only. */
  onTint?: boolean;
  /**
   * The label's least width in points, so a menu whose choices differ in
   * length keeps one size as the choice changes. iOS only.
   */
  labelMinWidth?: number;
};
