import type { ComponentType, Ref } from "react";
import type { NativeSyntheticEvent, ViewProps } from "react-native";

/** `setText` is missing from a build older than it. */
export type NativeSearchFieldRef = { setText?: (text: string) => Promise<void> };

export type NativeSearchFieldProps = ViewProps & {
  ref?: Ref<NativeSearchFieldRef>;
  placeholder: string;
  onFocusChange?: (event: NativeSyntheticEvent<{ focused: boolean }>) => void;
  onChangeText: (event: NativeSyntheticEvent<{ text: string }>) => void;
};

type ExpoGlobal = {
  expo?: { modules?: Record<string, unknown> };
};

/**
 * UIKit's search field, or null where it isn't built in (Android, web,
 * tests, or a build from before this module): a caller draws its own then.
 */
export const NativeSearchField: ComponentType<NativeSearchFieldProps> | null = (() => {
  if (!(globalThis as ExpoGlobal).expo?.modules?.SearchField) return null;
  // Loaded only where the module exists, so tests never touch Expo's view registry.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { requireNativeView } = require("expo") as typeof import("expo");
  return requireNativeView<NativeSearchFieldProps>("SearchField");
})();
