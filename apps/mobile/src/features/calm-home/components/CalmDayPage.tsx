import { Stack, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import type { ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { Screen } from "../../../shared/components/Screen";
import { getScreenBottomPadding } from "../../../shared/components/screen-layout";
import { Text } from "../../../shared/components/Text";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { mobileHomeGlass, mobileSpace, mobileTextWeighted } from "../../../shared/theme/tokens";
import { formatHomeDateLine } from "../../dashboard/lib/home-glass-header";
import { getCurrentTimeValue } from "../../schedule/lib/scheduleScreenHelpers";
import { useCalmSky } from "../hooks/useCalmSky";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { dealSaid } from "../lib/absence-words";
import type { CalmDay } from "../lib/calm-day";
import { addressHeadline } from "../lib/headline";
import { CalmBackdrop } from "./CalmBackdrop";

/**
 * A day with no work in it, as its own page: what the day is over the calm
 * Home's picture, with whatever there is to do about it at the foot.
 */
export function CalmDayPage({
  date,
  day,
  timeZone,
  refreshing,
  onRefresh,
  foot,
  inTabs = false,
}: {
  date: string;
  day: CalmDay;
  timeZone: string | null | undefined;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Pushed inside a tab, so the foot clears the tab bar. */
  inTabs?: boolean;
  /** Given the color of text set straight on the picture. */
  foot: (ink: string) => ReactNode;
}) {
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const bottomPaddingMode = inTabs ? "tabbed" : "stack";
  const minHeight =
    height - Math.max(insets.top, 8) - getScreenBottomPadding(bottomPaddingMode, insets.bottom);
  const now = useRealtimeNow();
  const firstName = useFirstName();
  const sky = useCalmSky({
    scene: day.scene,
    seasonDate: date,
    now,
    timeZone,
    todayDate: getIsoDateInTimeZone(now, timeZone),
    currentTime: getCurrentTimeValue(now, timeZone),
  });
  const dealt = dealSaid(day, sky.deal);
  return (
    <>
      <Stack.Screen
        options={{
          title: "",
          headerTransparent: true,
          headerStyle: { backgroundColor: "transparent" },
          headerTintColor: sky.ink.primary,
        }}
      />
      {focused ? <StatusBar style={sky.ink.isLight ? "light" : "dark"} /> : null}
      <Screen
        bottomPaddingMode={bottomPaddingMode}
        pageBackground={<CalmBackdrop sky={sky} />}
        refreshing={refreshing}
        refreshTint={sky.ink.primary}
        onRefresh={onRefresh}
      >
        <View style={[styles.page, { minHeight }]} testID="calm-day">
          <Text fit="fixed" style={[styles.eyebrow, { color: sky.ink.secondary }]}>
            {formatHomeDateLine(date)}
          </Text>
          <Text
            accessibilityRole="header"
            allowFontScaling={false}
            style={[styles.headline, { color: sky.ink.primary }]}
          >
            {addressHeadline(dealt.headline, firstName)}
          </Text>
          {dealt.line ? (
            <Text style={[styles.line, { color: sky.ink.secondary }]}>{dealt.line}</Text>
          ) : null}
          <View style={styles.foot}>{foot(sky.ink.primary)}</View>
        </View>
      </Screen>
    </>
  );
}

function useFirstName(): string | null {
  const bootstrap = useBootstrap(useAccessToken()).data;
  return bootstrap?.user?.firstName || bootstrap?.linkedEmployee?.firstName || null;
}

const styles = StyleSheet.create({
  page: {
    // Clear of the navigation bar, which floats over the picture.
    paddingTop: mobileSpace["5xl"] * 2 + mobileSpace["2xl"],
  },
  eyebrow: mobileHomeGlass.type.eyebrow,
  headline: {
    ...mobileHomeGlass.type.headline,
    marginTop: mobileSpace.sm,
  },
  line: {
    ...mobileTextWeighted("bodyStrong", "regular"),
    marginTop: mobileSpace.md,
  },
  foot: {
    flexGrow: 1,
    justifyContent: "flex-end",
    gap: mobileSpace.lg,
    paddingTop: mobileSpace["5xl"],
  },
});
