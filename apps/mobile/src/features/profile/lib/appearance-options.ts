import type { AppIconName } from "../../../shared/components/app-icons";
import type { ThemePreference } from "../../../shared/lib/theme-preference";

/** The two literal choices, then the one that defers to the phone. */
export const APPEARANCE_OPTIONS: { id: ThemePreference; label: string; icon: AppIconName }[] = [
  { id: "light", label: "Light", icon: "light" },
  { id: "dark", label: "Dark", icon: "moon" },
  { id: "system", label: "System", icon: "phone" },
];

const APPEARANCE_LABELS: Record<ThemePreference, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

/** The value on Profile's Appearance row. */
export function getThemePreferenceLabel(preference: ThemePreference): string {
  return APPEARANCE_LABELS[preference];
}
