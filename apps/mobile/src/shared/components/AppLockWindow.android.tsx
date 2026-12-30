import type { ReactNode } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { AppSplashScreen } from "./AppSplashScreen";

/**
 * A sheet here is a window of its own, and only a later window covers it. The
 * splash in the app's own window hides the page until that window is up.
 */
export function AppLockWindow({ children }: { children: ReactNode }) {
  return (
    <>
      <View style={StyleSheet.absoluteFill}>
        <AppSplashScreen />
      </View>
      <Modal
        animationType="none"
        navigationBarTranslucent
        // Back must not close the lock.
        onRequestClose={() => undefined}
        statusBarTranslucent
        visible
      >
        {children}
      </Modal>
    </>
  );
}
