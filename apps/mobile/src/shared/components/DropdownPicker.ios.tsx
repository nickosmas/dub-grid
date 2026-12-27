import { StyleSheet } from "react-native";
import { HStack, Host, Image, Menu, Picker, Text } from "@expo/ui/swift-ui";
import {
  buttonStyle,
  controlSize,
  dynamicTypeSize,
  environment,
  font,
  frame,
  imageScale,
  tag,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { useGlassTint } from "../layout/GlassSky";
import { useThemeMode } from "../providers/ThemeModeProvider";
import type { DropdownPickerProps } from "./SegmentedSwitch.types";

/**
 * Calendar's view choice: a glass button naming the chosen view with up and
 * down chevrons, opening a native menu that ticks it. A menu rather than a
 * menu-style picker, whose button ignores the control size, so it can stand
 * as tall as a segmented control beside it. It keeps the standard text size
 * whatever the system's, as the header it sits in does (owner, 2026-12-01).
 */
export function DropdownPicker<Value extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  style,
  size = "regular",
  onTint = false,
  labelMinWidth,
}: DropdownPickerProps<Value>) {
  const { resolvedTheme } = useThemeMode();
  const skyTint = useGlassTint();
  const glassTint = onTint ? skyTint : null;
  const chosen = options.find((option) => option.value === value)?.label ?? value;

  return (
    <Host
      // A new tint is a new glass: the button keeps the look it was first drawn with.
      key={glassTint ?? "clear"}
      matchContents
      ignoreSafeArea="all"
      style={[styles.host, style]}
    >
      <Menu
        label={
          <HStack
            modifiers={[
              ...(size === "large" ? [frame({ height: LARGE_LABEL_HEIGHT })] : []),
              ...(labelMinWidth != null ? [frame({ minWidth: labelMinWidth })] : []),
            ]}
            spacing={6}
          >
            {/* A large segmented control's own label: 16pt medium. SwiftUI's
                segmented picker takes no font, so this side follows it. */}
            <Text modifiers={size === "large" ? [font({ size: 16, weight: "medium" })] : []}>
              {chosen}
            </Text>
            <Image modifiers={[imageScale("small")]} systemName="chevron.up.chevron.down" />
          </HStack>
        }
        modifiers={[
          ...(glassTint
            ? [buttonStyle("glassProminent"), tint(glassTint)]
            : [buttonStyle("glass")]),
          controlSize("regular"),
          dynamicTypeSize("large"),
          environment("colorScheme", onTint ? "dark" : resolvedTheme),
        ]}
      >
        <Picker
          label={accessibilityLabel}
          selection={value}
          onSelectionChange={(next) => onChange(next as Value)}
        >
          {options.map((option) => (
            <Text key={option.value} modifiers={[tag(option.value)]}>
              {option.label}
            </Text>
          ))}
        </Picker>
      </Menu>
    </Host>
  );
}

// A glass button's own size steps miss a large segmented control's height (37
// and 57pt against its 49), so a large one stands its label to that height.
const LARGE_LABEL_HEIGHT = 34;

const styles = StyleSheet.create({
  host: {
    alignSelf: "center",
  },
});
