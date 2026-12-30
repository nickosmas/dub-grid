import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

/**
 * Holds the app lock's cover above the whole app. iOS and Android present
 * sheets above the app's own views, so there it is a layer over those too
 * (`AppLockWindow.ios.tsx`, `AppLockWindow.android.tsx`).
 */
export function AppLockWindow({ children }: { children: ReactNode }) {
  return <View style={StyleSheet.absoluteFill}>{children}</View>;
}
