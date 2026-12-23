import { useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getScreenBottomPadding, getScreenGutter } from "../../../shared/components/screen-layout";
import { WashInkFixed } from "../../../shared/layout/WashInk";
import { mobileSpace, mobileSpacing } from "../../../shared/theme/tokens";
import { HomeGlassWeek } from "../../dashboard/components/HomeGlassHeader";
import type { CalmSky } from "../hooks/useCalmSky";
import type { CalmHome } from "../lib/calm-home";
import { useCalmMarks } from "../lib/foot";
import { calmPillWords, isCalmPillWeek } from "../lib/pill-words";
import { CalmSentence, CardsOverSky, WeekRows, measureSettled } from "./CalmHomePage";
import { CALM_PILL_HEIGHT, CALM_PILL_ICON_SIZE, CalmPill } from "./CalmPill";
import { AppIcon } from "../../../shared/components/AppIcon";

/** The half before the fold, inside the page's gutters. */
function useNearHalf(): number {
  return useWindowDimensions().width / 2 - useSafeAreaInsets().left - 2 * getScreenGutter();
}

/** Clear space under the pill; open, the Duo's tab bar stands in the side column. */
function useFootGap(): number {
  return Math.max(useSafeAreaInsets().bottom, mobileSpace.lg);
}

/**
 * The calm page open on the iPhone Duo, for a week with none of your shifts
 * (owner, 2026-12-21): its sentence takes the greeting's place in
 * `DuoHomeLayout`'s header, beside the switches, which keep their place. It
 * says where the picture may stand: under the switches, down to the pill.
 */
export function CalmWideWords({
  calm,
  firstName,
  sky,
  todayDate,
  picturesFrom,
}: {
  calm: CalmHome;
  firstName: string | null;
  sky: CalmSky;
  todayDate: string;
  /** How far under the words' top the switches beside them end. */
  picturesFrom: number;
}) {
  const focused = useIsFocused();
  const marks = useCalmMarks();
  const open = useRef<View>(null);
  const footGap = useFootGap();
  const nearHalf = useNearHalf();
  const { height } = useWindowDimensions();
  const moved = marks.moved.use();
  useEffect(() => {
    marks.foot.set(height - footGap - CALM_PILL_HEIGHT);
    measureSettled(open, marks.open.set);
  }, [footGap, height, marks, moved]);
  return (
    <View
      onLayout={({ nativeEvent }) => marks.words.set(nativeEvent.layout.height)}
      style={{ maxWidth: nearHalf }}
    >
      {focused ? <StatusBar style={sky.ink.isLight ? "light" : "dark"} /> : null}
      <CalmSentence calm={calm} firstName={firstName} sky={sky} todayDate={todayDate} />
      <View
        ref={open}
        onLayout={() => measureSettled(open, marks.open.set)}
        pointerEvents="none"
        style={[styles.open, { top: picturesFrom }]}
      />
    </View>
  );
}

/**
 * Under those words: the week on screen by its name and dates, and at the foot
 * the pill naming the next shift, which goes to the week holding it. All in the
 * half before the fold, clear of the picture. Team's cards take the whole
 * width, over the same picture veiled.
 */
export function CalmWideBody({
  calm,
  sky,
  week,
  notices,
  onOpenWeek,
  team,
}: {
  calm: CalmHome;
  sky: CalmSky;
  week: ComponentProps<typeof HomeGlassWeek>;
  /** A schedule that changed since your last look. */
  notices: ReactNode;
  onOpenWeek: (date: string) => void;
  /** The team's cards for the week on screen, when Team is chosen. */
  team?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const footGap = useFootGap();
  const nearHalf = useNearHalf();
  const { height } = useWindowDimensions();
  const words = useCalmMarks().words.use();
  const body = useRef<View>(null);
  const [top, setTop] = useState<number | null>(null);
  // A sentence a line shorter, or a fold, moves this page without laying it out again.
  useEffect(() => measureSettled(body, setTop), [height, nearHalf, words]);
  const { next } = calm;
  const pill =
    next && isCalmPillWeek(week.range, week.todayDate)
      ? calmPillWords(next, week.todayDate, sky.deal)
      : null;
  if (team != null) {
    return (
      <View>
        <WashInkFixed tone={sky.ink.isLight ? "blue" : "light"}>
          <HomeGlassWeek {...week} />
        </WashInkFixed>
        <View style={styles.team}>
          <WeekRows isLoading={week.loading ?? false}>
            <CardsOverSky sky={sky}>{team}</CardsOverSky>
          </WeekRows>
        </View>
      </View>
    );
  }
  return (
    <View
      ref={body}
      onLayout={() => measureSettled(body, setTop)}
      style={{
        width: nearHalf,
        // Down to the foot of the screen, through the padding a page leaves there.
        minHeight: top == null ? undefined : height - top - footGap,
        marginBottom: footGap - getScreenBottomPadding("tabbed", insets.bottom),
      }}
    >
      <WashInkFixed tone={sky.ink.isLight ? "blue" : "light"}>
        <HomeGlassWeek {...week} hours={0} shiftCount={0} />
      </WashInkFixed>
      {notices}
      <View style={styles.foot}>
        {/* Not before the page knows how far down its foot is, or the pill would jump there. */}
        {pill && next && top != null ? (
          <CalmPill
            {...pill}
            icon={(color) => <AppIcon color={color} name="calendar" size={CALM_PILL_ICON_SIZE} />}
            tone={sky.pill}
            onPress={() => onOpenWeek(next.date)}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  open: {
    position: "absolute",
  },
  team: {
    paddingTop: mobileSpacing.sectionGap,
  },
  foot: {
    flexGrow: 1,
    justifyContent: "flex-end",
    paddingTop: mobileSpace["2xl"],
  },
});
