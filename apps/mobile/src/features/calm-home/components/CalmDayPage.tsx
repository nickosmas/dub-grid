import { Stack, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { FitLines } from "../../../shared/components/FitLines";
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
import type { CalmDay as CalmDayWords } from "../lib/calm-day";
import { CalmMarksContext, createCalmMarks, useCalmMarks } from "../lib/foot";
import { addressHeadline } from "../lib/headline";
import type { CalmPillTone } from "../lib/scene";
import { CalmBackdrop } from "./CalmBackdrop";
import { useCalmPageHeight } from "./CalmHomePage";
import { CALM_PILL_HEIGHT } from "./CalmPill";

/** The navigation bar's row, which floats over the picture with the back button in it. */
const NAV_BAR_HEIGHT = 44;

type CalmDayPageProps = {
  date: string;
  day: CalmDayWords;
  timeZone: string | null | undefined;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Pushed inside a tab, so the foot sits just above the tab bar. */
  inTabs?: boolean;
  /** What needs you that day, under the words as Home's notices are. */
  top?: (ink: string) => ReactNode;
  /** The one thing at the foot, given the tone a pill there takes. */
  foot: (tone: CalmPillTone) => ReactNode;
};

/**
 * A day with no work in it, as its own page: the calm Home itself (its
 * picture, words and foot, laid out the same way) with a back button in place
 * of the bell, the week and the switch (owner, 2026-12-15). It keeps its own
 * marks, so its picture never moves Home's, still mounted under it.
 */
export function CalmDayPage(props: CalmDayPageProps) {
  const [marks] = useState(createCalmMarks);
  return (
    <CalmMarksContext.Provider value={marks}>
      <CalmDay {...props} />
    </CalmMarksContext.Provider>
  );
}

function CalmDay({
  date,
  day,
  timeZone,
  refreshing,
  onRefresh,
  top,
  foot,
  inTabs = false,
}: CalmDayPageProps) {
  const focused = useIsFocused();
  const now = useRealtimeNow();
  const firstName = useFirstName();
  const { minHeight, pull } = usePageHeight(inTabs);
  const marks = useCalmMarks();
  const open = useRef<View>(null);
  const footRef = useRef<View>(null);
  useEffect(
    () => () => {
      marks.foot.set(null);
      marks.open.set(null);
    },
    [marks],
  );
  const sky = useCalmSky({
    scene: day.scene,
    seasonDate: date,
    now,
    timeZone,
    todayDate: getIsoDateInTimeZone(now, timeZone),
    currentTime: getCurrentTimeValue(now, timeZone),
  });
  const dealt = dealSaid(day, sky.deal);
  const above = top?.(sky.ink.primary);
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
        bottomPaddingMode={inTabs ? "tabbed" : "stack"}
        pageBackground={<CalmBackdrop centered sky={sky} />}
        refreshing={refreshing}
        refreshTint={sky.ink.primary}
        onRefresh={onRefresh}
      >
        <View
          style={[styles.page, { minHeight: minHeight + pull, marginBottom: -pull }]}
          testID="calm-day"
        >
          <Text fit="fixed" style={[styles.date, { color: sky.ink.secondary }]}>
            {formatHomeDateLine(date)}
          </Text>
          <FitLines
            accessibilityRole="header"
            allowFontScaling={false}
            maxLines={2}
            style={[styles.headline, { color: sky.ink.primary }]}
          >
            {addressHeadline(dealt.headline, firstName)}
          </FitLines>
          {dealt.line ? (
            <Text style={[styles.line, { color: sky.ink.secondary }]}>{dealt.line}</Text>
          ) : null}
          {above ? <View style={styles.notices}>{above}</View> : null}
          {/* Where the page is open: the picture centers what goes on in it here. */}
          <View
            ref={open}
            style={styles.open}
            onLayout={() =>
              open.current?.measureInWindow((_x, y) =>
                marks.open.set(Number.isFinite(y) ? y : null),
              )
            }
          >
            <View
              ref={footRef}
              style={styles.foot}
              onLayout={() =>
                footRef.current?.measureInWindow((_x, y) =>
                  marks.foot.set(Number.isFinite(y) ? y : null),
                )
              }
            >
              {foot(sky.pill)}
            </View>
          </View>
        </View>
      </Screen>
    </>
  );
}

/** Pushed in a tab, the page fills to the tab bar as Home does; pushed alone, to the foot of the screen. */
function usePageHeight(inTabs: boolean): { minHeight: number; pull: number } {
  const tabbed = useCalmPageHeight();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  if (inTabs) return { minHeight: tabbed.minHeight - NAV_BAR_HEIGHT, pull: tabbed.pull };
  return {
    minHeight:
      height -
      Math.max(insets.top, 8) -
      NAV_BAR_HEIGHT -
      getScreenBottomPadding("stack", insets.bottom),
    pull: 0,
  };
}

function useFirstName(): string | null {
  const bootstrap = useBootstrap(useAccessToken()).data;
  return bootstrap?.user?.firstName || bootstrap?.linkedEmployee?.firstName || null;
}

const styles = StyleSheet.create({
  page: {
    // Clear of the navigation bar and its back button, which float over the picture.
    marginTop: NAV_BAR_HEIGHT,
    paddingTop: mobileSpace.sm,
  },
  date: mobileHomeGlass.type.date,
  headline: mobileHomeGlass.type.headline,
  line: {
    ...mobileTextWeighted("bodyStrong", "regular"),
    marginTop: mobileSpace.xs,
  },
  notices: {
    gap: mobileSpace.lg,
    marginTop: mobileSpace.lg,
  },
  open: {
    flexGrow: 1,
    justifyContent: "flex-end",
    paddingTop: mobileSpace["4xl"],
  },
  foot: {
    minHeight: CALM_PILL_HEIGHT,
    gap: mobileSpace.lg,
  },
});
