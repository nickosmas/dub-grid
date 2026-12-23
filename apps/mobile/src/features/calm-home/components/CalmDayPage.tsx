import { Stack, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getIsoDateInTimeZone } from "@dubgrid/schedule-core";
import { FitLines } from "../../../shared/components/FitLines";
import { Screen } from "../../../shared/components/Screen";
import { getScreenBottomPadding, getScreenGutter } from "../../../shared/components/screen-layout";
import { Text } from "../../../shared/components/Text";
import { useRealtimeNow } from "../../../shared/hooks/useRealtimeNow";
import { mobileHomeGlass, mobileSpace, mobileTextWeighted } from "../../../shared/theme/tokens";
import { formatHomeDateLine } from "../../dashboard/lib/home-glass-header";
import { getCurrentTimeValue } from "../../schedule/lib/scheduleScreenHelpers";
import { useCalmSky, type CalmSky } from "../hooks/useCalmSky";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { dealSaid } from "../lib/absence-words";
import type { CalmDay } from "../lib/calm-day";
import { CalmMarksContext, createCalmMarks, useCalmMarks } from "../lib/foot";
import { addressHeadline } from "../lib/headline";
import type { CalmPillTone } from "../lib/scene";
import { CalmBackdrop } from "./CalmBackdrop";
import { useCalmPageHeight } from "./CalmHomePage";

type CalmDayPageProps = {
  date: string;
  day: CalmDay;
  timeZone: string | null | undefined;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Pushed inside a tab, so the foot clears the tab bar. */
  inTabs?: boolean;
  /** Given the color of text set straight on the picture. */
  foot?: ReactNode;
  /** The see-through pill under the foot, just above the tab bar, such as who's working. */
  pill?: (tone: CalmPillTone) => ReactNode;
  /**
   * The day pane beside Home's week on the open iPhone Duo: no bar or scroll
   * of its own, and the picture fills the pane to the screen's edges.
   */
  embedded?: boolean;
};

/**
 * A day with no work in it, as its own page: what the day is over the calm
 * Home's picture, with whatever there is to do about it at the foot. It keeps
 * its own marks, so where its foot lies never moves Home's picture, still
 * mounted under it.
 */
export function CalmDayPage(props: CalmDayPageProps) {
  const [marks] = useState(createCalmMarks);
  return (
    <CalmMarksContext.Provider value={marks}>
      <CalmDayPageBody {...props} />
    </CalmMarksContext.Provider>
  );
}

function CalmDayPageBody(props: CalmDayPageProps) {
  return props.embedded ? <CalmDayPane {...props} /> : <CalmDayScreen {...props} />;
}

/** What the day says and how it looks, the same pushed or in a pane. */
function useCalmDayLook({ date, day, timeZone }: CalmDayPageProps) {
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
  return { sky, headline: addressHeadline(dealt.headline, firstName), line: dealt.line };
}

/** Where the page opens up under the words, for the picture to center in, and where its foot begins. */
function useCalmDayMarks() {
  const marks = useCalmMarks();
  const wordsRef = useRef<View>(null);
  const footRef = useRef<View>(null);
  useEffect(
    () => () => {
      marks.foot.set(null);
      marks.open.set(null);
    },
    [marks],
  );
  return {
    wordsRef,
    footRef,
    markWords: () =>
      wordsRef.current?.measureInWindow((_x, y, _width, wordsHeight) =>
        marks.open.set(Number.isFinite(y + wordsHeight) ? y + wordsHeight : null),
      ),
    markFoot: () =>
      footRef.current?.measureInWindow((_x, y) => marks.foot.set(Number.isFinite(y) ? y : null)),
  };
}

function CalmDayWords({
  date,
  sky,
  headline,
  line,
}: {
  date: string;
  sky: CalmSky;
  headline: string;
  line: string | null | undefined;
}) {
  return (
    <>
      <Text fit="fixed" style={[styles.eyebrow, { color: sky.ink.secondary }]}>
        {formatHomeDateLine(date)}
      </Text>
      <FitLines
        accessibilityRole="header"
        allowFontScaling={false}
        maxLines={2}
        style={[styles.headline, { color: sky.ink.primary }]}
      >
        {headline}
      </FitLines>
      {line ? <Text style={[styles.line, { color: sky.ink.secondary }]}>{line}</Text> : null}
    </>
  );
}

/**
 * In the open iPhone Duo's day pane: the same words, picture and pill as the
 * pushed page, the picture under the whole pane, down to the foot of the
 * screen and under the side column.
 */
function CalmDayPane(props: CalmDayPageProps) {
  const { date, foot, pill } = props;
  const insets = useSafeAreaInsets();
  const { sky, headline, line } = useCalmDayLook(props);
  const { wordsRef, footRef, markWords, markFoot } = useCalmDayMarks();
  const gutter = getScreenGutter();
  return (
    <View style={styles.pane} testID="calm-day">
      <CalmBackdrop centered sky={sky} />
      <View
        style={[
          styles.panePage,
          {
            paddingLeft: gutter + insets.left,
            paddingRight: gutter + insets.right,
            paddingBottom: Math.max(insets.bottom, mobileSpace.lg),
          },
        ]}
      >
        <View ref={wordsRef} onLayout={markWords}>
          <CalmDayWords date={date} headline={headline} line={line} sky={sky} />
        </View>
        <View style={styles.foot}>
          <View ref={footRef} style={styles.footItems} onLayout={markFoot}>
            {foot}
            {pill?.(sky.pill)}
          </View>
        </View>
      </View>
    </View>
  );
}

function CalmDayScreen(props: CalmDayPageProps) {
  const { date, refreshing, onRefresh, foot, pill, inTabs = false } = props;
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const bottomPaddingMode = inTabs ? "tabbed" : "stack";
  const tabbed = useCalmPageHeight();
  const minHeight =
    height - Math.max(insets.top, 8) - getScreenBottomPadding(bottomPaddingMode, insets.bottom);
  // In a tab the foot reaches into the bottom padding, so the pill sits just
  // above the tab bar, as Home's does.
  const pull = inTabs ? tabbed.pull : 0;
  const { sky, headline, line } = useCalmDayLook(props);
  const { wordsRef, footRef, markWords, markFoot } = useCalmDayMarks();
  const pillNode = pill?.(sky.pill);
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
        pageBackground={<CalmBackdrop centered sky={sky} />}
        refreshing={refreshing}
        refreshTint={sky.ink.primary}
        onRefresh={onRefresh}
      >
        <View
          style={[styles.page, { minHeight: minHeight + pull, marginBottom: -pull }]}
          testID="calm-day"
        >
          {/* Where the page opens up: the picture centers what goes on in it under here. */}
          <View ref={wordsRef} onLayout={markWords}>
            <CalmDayWords date={date} headline={headline} line={line} sky={sky} />
          </View>
          <View style={styles.foot}>
            {/* The picture ends above what sits at the foot, so nothing there covers it. */}
            <View ref={footRef} style={styles.footItems} onLayout={markFoot}>
              {foot}
              {pillNode}
            </View>
          </View>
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
  pane: {
    flex: 1,
  },
  panePage: {
    flex: 1,
    paddingTop: mobileSpace.lg,
  },
  page: {
    // Clear of the navigation bar, which floats over the picture.
    paddingTop: mobileSpace["5xl"] * 2 + mobileSpace["2xl"],
  },
  eyebrow: mobileHomeGlass.type.date,
  headline: {
    ...mobileHomeGlass.type.headline,
  },
  line: {
    ...mobileTextWeighted("bodyStrong", "regular"),
    marginTop: mobileSpace.xs,
  },
  foot: {
    flexGrow: 1,
    justifyContent: "flex-end",
    paddingTop: mobileSpace["5xl"],
  },
  footItems: {
    gap: mobileSpace.lg,
  },
});
