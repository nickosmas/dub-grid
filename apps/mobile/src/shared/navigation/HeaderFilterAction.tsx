import { Platform, StyleSheet } from "react-native";
import { Stack } from "expo-router";
import { Pressable } from "../components/Pressable";
import { useMobileColors } from "../providers/ThemeModeProvider";
import { AppIcon } from "../components/AppIcon";
import { APP_ICONS } from "../components/app-icons";

/**
 * A screen's Filter in the native navigation bar, trailing unless the screen
 * puts it first (People, where Add holds the trailing edge): a Liquid
 * Glass bar button on iOS 26 and a Material icon button on Android, filled
 * with the brand color while any filter is on.
 */
export function HeaderFilterAction({
  accessibilityLabel,
  activeCount,
  onPress,
  placement = "right",
}: {
  accessibilityLabel: string;
  activeCount: number;
  onPress: () => void;
  placement?: "left" | "right";
}) {
  const mobileColors = useMobileColors();
  const isFiltered = activeCount > 0;
  const label = isFiltered ? `${accessibilityLabel}, ${activeCount} active` : accessibilityLabel;

  return (
    <Stack.Toolbar placement={placement}>
      {Platform.OS === "android" ? (
        <Stack.Toolbar.View>
          <Pressable
            accessibilityLabel={label}
            accessibilityRole="button"
            android_ripple={{ color: mobileColors.rippleNeutral, borderless: false }}
            onPress={onPress}
            style={[styles.androidFilter, isFiltered && { backgroundColor: mobileColors.brand }]}
          >
            <AppIcon
              color={isFiltered ? mobileColors.textInverse : mobileColors.textPrimary}
              name="filter"
              size={24}
            />
          </Pressable>
        </Stack.Toolbar.View>
      ) : (
        <Stack.Toolbar.Button
          accessibilityLabel={label}
          icon={APP_ICONS.filter.ios}
          tintColor={isFiltered ? mobileColors.brand : undefined}
          variant={isFiltered ? "prominent" : "plain"}
          onPress={onPress}
        />
      )}
    </Stack.Toolbar>
  );
}

const styles = StyleSheet.create({
  // Material 3's icon button: 40dp, and filled with the brand color while on.
  androidFilter: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});
