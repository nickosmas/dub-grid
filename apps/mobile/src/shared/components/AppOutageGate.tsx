import { useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import * as SplashScreen from "expo-splash-screen";
import { useMobileColors } from "../providers/ThemeModeProvider";
import type { MobileColors } from "../theme/tokens";
import { useAppOutage, webScheduleUrl } from "../lib/app-outage";
import { getMobileEnvConfig } from "../lib/env";
import { openInAppBrowser } from "../lib/inAppBrowser";
import { loadLastOrg } from "../lib/session";
import { ContentUnavailable } from "./ContentUnavailable";

const RECHECK_INTERVAL_MS = 60_000;

/**
 * Covers the app while the server says it is switched off. The first request
 * that gets through takes the cover away, so nobody has to press Try again.
 */
export function AppOutageGate({ children }: PropsWithChildren) {
  const unavailable = useAppOutage();
  const queryClient = useQueryClient();
  const colors = useMobileColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!unavailable) return;
    // The splash may still be up when the first request is refused.
    SplashScreen.hideAsync().catch(() => {});
    // A page underneath can hold the keyboard, or take focus after this shows.
    Keyboard.dismiss();
    const keyboard = Keyboard.addListener("keyboardWillShow", () => Keyboard.dismiss());
    const keyboardShown = Keyboard.addListener("keyboardDidShow", () => Keyboard.dismiss());
    const timer = setInterval(() => void queryClient.invalidateQueries(), RECHECK_INTERVAL_MS);
    return () => {
      keyboard.remove();
      keyboardShown.remove();
      clearInterval(timer);
    };
  }, [queryClient, unavailable]);

  async function openOnWeb() {
    const org = await loadLastOrg().catch(() => null);
    await openInAppBrowser(
      webScheduleUrl(getMobileEnvConfig().apiBaseUrl, org?.slug ?? null),
      colors,
    );
  }

  async function tryAgain() {
    setChecking(true);
    try {
      await queryClient.invalidateQueries();
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      {children}
      {unavailable ? (
        <View accessibilityViewIsModal style={styles.cover}>
          <ContentUnavailable
            iconName="phoneOff"
            title="The app is unavailable right now"
            body="We're working to bring it back. You can still see your schedule on the web."
            primaryAction={{ label: "Open on the web", onPress: openOnWeb }}
            secondaryAction={{ label: "Try again", loading: checking, onPress: tryAgain }}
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
      paddingHorizontal: 32,
    },
  });
}
