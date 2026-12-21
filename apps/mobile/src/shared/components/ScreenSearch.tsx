import { Stack } from "expo-router";
import type { NativeStackNavigationOptions } from "expo-router/native-stack";
import { useImperativeHandle, useRef, type Ref } from "react";
import type { SearchBarCommands } from "react-native-screens";
import { useMobileColors } from "../providers/ThemeModeProvider";
import type { MobileColors } from "../theme/tokens";

/** Fills a search field from outside it, as a tapped suggestion does. */
export type SearchFieldHandle = { fill: (text: string) => void };

export type ScreenSearchProps = {
  placeholder: string;
  onSearchChange: (text: string) => void;
  /** The field is in use: from its first tap until it's cancelled. */
  onOpenChange?: (open: boolean) => void;
  ref?: Ref<SearchFieldHandle>;
};

function searchBarColors(mobileColors: MobileColors) {
  return {
    // Android's app-bar search draws in these; iOS keeps its system field.
    headerIconColor: mobileColors.textPrimary,
    textColor: mobileColors.textPrimary,
    hintTextColor: mobileColors.textSubtle,
    tintColor: mobileColors.brand,
  } as const;
}

/**
 * A screen's search field: the platform's own search in the navigation bar,
 * under the large title on iOS and as the app bar's search action on
 * Android, in DubGrid's colors.
 */
export function ScreenSearch({
  placeholder,
  onSearchChange,
  onOpenChange,
  ref,
}: ScreenSearchProps) {
  const mobileColors = useMobileColors();
  const bar = useRef<SearchBarCommands>(null);
  useImperativeHandle(
    ref,
    () => ({
      fill: (text) => {
        bar.current?.setText(text);
        bar.current?.blur();
        onSearchChange(text);
      },
    }),
    [onSearchChange],
  );
  const close = () => {
    onSearchChange("");
    onOpenChange?.(false);
  };
  return (
    <Stack.SearchBar
      {...searchBarColors(mobileColors)}
      ref={bar}
      hideWhenScrolling={false}
      // Under the large title on every screen; on a pushed page iOS 26 would
      // otherwise move it to the bottom toolbar.
      placement="stacked"
      placeholder={placeholder}
      onChangeText={(event) => onSearchChange(event.nativeEvent.text)}
      onFocus={() => onOpenChange?.(true)}
      onOpen={() => onOpenChange?.(true)}
      onCancelButtonPress={close}
      onClose={close}
    />
  );
}

/**
 * The search bar as a route option, for a pushed screen whose search has to
 * exist before the push lays out its large title (iOS 26 draws a field added
 * later over the title). The screen still renders `ScreenSearch` for its
 * handlers.
 */
export function screenSearchRouteOptions(
  placeholder: string,
  mobileColors: MobileColors,
): NativeStackNavigationOptions {
  return {
    headerSearchBarOptions: {
      ...searchBarColors(mobileColors),
      placement: "stacked",
      hideWhenScrolling: false,
      placeholder,
    },
  };
}
