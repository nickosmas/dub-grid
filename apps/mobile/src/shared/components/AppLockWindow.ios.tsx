import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";

/** Added to the window itself, after any sheet already up, so it covers it. */
export function AppLockWindow({ children }: { children: ReactNode }) {
  return (
    <FullWindowOverlay>
      <View style={StyleSheet.absoluteFill}>{children}</View>
    </FullWindowOverlay>
  );
}
