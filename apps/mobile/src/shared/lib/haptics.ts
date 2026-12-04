import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

export function hapticSelection(): void {
  if (Platform.OS === "web") return;
  void Haptics.selectionAsync().catch(() => {});
}

export function hapticImpact(strength: "light" | "medium" | "heavy" = "light"): void {
  if (Platform.OS === "web") return;
  const style =
    strength === "heavy"
      ? Haptics.ImpactFeedbackStyle.Heavy
      : strength === "medium"
        ? Haptics.ImpactFeedbackStyle.Medium
        : Haptics.ImpactFeedbackStyle.Light;
  void Haptics.impactAsync(style).catch(() => {});
}

export function hapticNotify(type: "success" | "warning" | "error"): void {
  if (Platform.OS === "web") return;
  const feedback =
    type === "success"
      ? Haptics.NotificationFeedbackType.Success
      : type === "warning"
        ? Haptics.NotificationFeedbackType.Warning
        : Haptics.NotificationFeedbackType.Error;
  void Haptics.notificationAsync(feedback).catch(() => {});
}

/**
 * For a native control that already plays its own tick on iOS (UISwitch,
 * UIRefreshControl): Android's equivalents are silent, so only Android gets one
 * here, and an iPhone never feels two.
 */
export function hapticWhereControlIsSilent(kind: "selection" | "light"): void {
  if (Platform.OS !== "android") return;
  if (kind === "selection") hapticSelection();
  else hapticImpact("light");
}
