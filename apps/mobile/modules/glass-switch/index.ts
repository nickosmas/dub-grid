import type { ComponentType } from "react";
import type { NativeSyntheticEvent, ViewProps } from "react-native";

export type NativeGlassSwitchProps = ViewProps & {
  labels: readonly string[];
  selectedIndex: number;
  colorScheme: "light" | "dark";
  thumbColor: string;
  idleColor: string;
  chosenColor: string;
  fontFamily: string;
  fontSize: number;
  isEnabled: boolean;
  label?: string;
  onSelect: (event: NativeSyntheticEvent<{ index: number }>) => void;
};

type ExpoGlobal = {
  expo?: { modules?: Record<string, unknown> };
};

/**
 * UIKit's segmented control in the app's colors, or null where it isn't built
 * in (Android, web, tests, or a build from before this module): a caller draws
 * its own then.
 */
export const NativeGlassSwitch: ComponentType<NativeGlassSwitchProps> | null = (() => {
  if (!(globalThis as ExpoGlobal).expo?.modules?.GlassSwitch) return null;
  // Loaded only where the module exists, so tests never touch Expo's view registry.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { requireNativeView } = require("expo") as typeof import("expo");
  return requireNativeView<NativeGlassSwitchProps>("GlassSwitch");
})();
