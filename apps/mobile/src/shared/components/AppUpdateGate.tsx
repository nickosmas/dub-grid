import { useEffect, useMemo, type PropsWithChildren } from "react";
import { StyleSheet, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import * as SplashScreen from "expo-splash-screen";
import { useMobileColors } from "../providers/ThemeModeProvider";
import type { MobileColors } from "../theme/tokens";
import { clearAppUpdateRequired, useAppUpdateRequired } from "../lib/app-update";
import { ContentUnavailable } from "./ContentUnavailable";

/**
 * Covers the app once the server says this version is no longer supported
 * (status 426, MOBILE_MIN_APP_VERSION). Try again asks the server once more,
 * so a minimum lowered by mistake lets the app back in without a reinstall.
 */
export function AppUpdateGate({ children }: PropsWithChildren) {
  const required = useAppUpdateRequired();
  const queryClient = useQueryClient();
  const colors = useMobileColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // The splash may still be up when the first request is refused.
  useEffect(() => {
    if (required) SplashScreen.hideAsync().catch(() => {});
  }, [required]);

  return (
    <>
      {children}
      {required ? (
        <View accessibilityViewIsModal style={styles.cover}>
          <ContentUnavailable
            iconName="arrow-up-circle-outline"
            title="Update the app"
            body="This version is no longer supported. Install the latest version to keep going."
            primaryAction={{
              label: "Try again",
              onPress: () => {
                clearAppUpdateRequired();
                void queryClient.invalidateQueries();
              },
            }}
          />
        </View>
      ) : null}
    </>
  );
}

function createStyles(colors: MobileColors) {
  return StyleSheet.create({
    cover: {
      ...StyleSheet.absoluteFill,
      backgroundColor: colors.background,
      justifyContent: "center",
    },
  });
}
