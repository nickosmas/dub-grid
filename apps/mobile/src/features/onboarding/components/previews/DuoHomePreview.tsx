import { useMemo, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import { mobileSpace, type MobileColors } from "../../../../shared/theme/tokens";
import {
  DuoHomeWeek,
  HomeGlassGreeting,
  HomeGlassHeader,
} from "../../../dashboard/components/HomeGlassHeader";
import { HomeGlassWash } from "../../../dashboard/components/HomeGlassWash";
import { WashInkFixed } from "../../../../shared/layout/WashInk";
import { MeHeroCard, UpcomingShiftsSection } from "../../../schedule/components/MyScheduleSections";
import { WorkingWithYou } from "../../../schedule/components/WorkingWithYou";
import { PreviewFade } from "./PreviewFade";
import { usePreviewHome } from "./preview-home";
import { PREVIEW_TIME } from "./sample-data";
import {
  DUO_COLUMN,
  DuoColumn,
  DUO_LIST_WIDTH,
  DUO_OPEN,
  OpenDuoFrame,
  previewBezel,
} from "./PreviewFrames";
import { getScreenGutter } from "../../../../shared/components/screen-layout";
import { GREETING_HEIGHT, HomeSpanMenu } from "../../../schedule/components/DuoHomeLayout";

// The iPhone Duo's outer screen, closed, in points.
const CLOSED = { width: 466, height: 678, hinge: 8, radius: 59 };
const BEZEL = 6;
// The closed frame's share of the slot's width, as the phone's is.
const CLOSED_WIDTH_RATIO = 0.75;
const MAX_CLOSED_WIDTH = 330;
const FADE_SHARE = 0.2;
const noop = () => undefined;

/**
 * Home on an iPhone Duo, for the tour on one: open, the week on the left and
 * the shift on the right, with no crease drawn, since the Duo's own fold is one; closed, the outer screen with
 * its rounded trailing corners, fading at the foot as the phone does. Both
 * keep the side column with the status bar, the bell, the arrows and the tabs.
 */
export function DuoHomePreview({ open }: { open: boolean }) {
  return open ? <OpenDuo /> : <ClosedDuo />;
}

function OpenDuo() {
  return (
    <OpenDuoFrame
      wash
      detail={<OpenDay />}
      header={<DuoHomeHeader />}
      list={<DuoHomeList />}
      tab="home"
      toolGroups={[["alerts"], ["back"], ["forward"]]}
    />
  );
}

/** Home's header on the open Duo (`DuoHomeLayout`): the greeting, and Week | Month over the day. */
export function DuoHomeHeader() {
  const { sample, greeting } = usePreviewHome();
  return (
    <View style={duo.header}>
      <View style={duo.heading}>
        <HomeGlassGreeting
          oneLine
          firstName={greeting.firstName}
          greeting={greeting.greeting}
          ownsStatusBar={false}
          todayDate={sample.today}
        />
      </View>
      <View style={duo.switches}>
        <View>
          <HomeSpanMenu onTint span={WEEK} />
        </View>
      </View>
    </View>
  );
}

const WEEK = { value: "week", onChange: noop } as const;

/** Home's left half on the open Duo: the week's hours and its days, the day beside it marked. */
export function DuoHomeList() {
  const { sample } = usePreviewHome();
  return (
    <View style={duo.list}>
      <DuoHomeWeek
        hours={sample.week.hours}
        range={sample.week.range}
        shiftCount={sample.week.entries.length}
        todayDate={sample.today}
      />
      <UpcomingShiftsSection
        highlightedDate={sample.today}
        items={sample.week.items}
        onPressDay={noop}
        onPressEntry={noop}
        todayDate={sample.today}
        weekDays={sample.week.weekDays}
      />
    </View>
  );
}

/** Today as Home's right half draws it: the shift, then who works it with you. */
function OpenDay() {
  const isDark = useIsDarkMode();
  const { sample } = usePreviewHome();
  const people = <WorkingWithYou people={sample.shiftmates} />;
  return (
    <View style={duo.day}>
      <HeroCard oneShift />
      {/* Past where the wash turns light, which only the full-size screen can measure. */}
      {isDark ? people : <WashInkFixed tone="light">{people}</WashInkFixed>}
    </View>
  );
}

const GUTTER = getScreenGutter();
// Where `DuoHomeLayout` and `HomeDayPane` stand things on the open Duo.
const duo = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: mobileSpace.md,
    paddingTop: mobileSpace["2xl"],
    paddingBottom: mobileSpace.md,
    paddingHorizontal: GUTTER,
  },
  heading: {
    flex: 1,
    minWidth: 0,
  },
  switches: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    minHeight: GREETING_HEIGHT,
    width: DUO_OPEN.width - DUO_COLUMN - DUO_LIST_WIDTH - 2 * (GUTTER + mobileSpace.md),
    marginRight: mobileSpace.md,
  },
  // Runs past the frame as a scrolling page does, at its own height.
  list: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    gap: mobileSpace.lg,
    paddingHorizontal: GUTTER,
  },
  day: {
    gap: mobileSpace.xl,
    paddingHorizontal: GUTTER + mobileSpace.md,
  },
});

const NOBODY: MobileScheduleEntry[] = [];

/** The shift card. With the people listed under it, it leaves out their faces. */
function HeroCard({ oneShift = false }: { oneShift?: boolean }) {
  const { sample } = usePreviewHome();
  return (
    <MeHeroCard
      oneShift={oneShift}
      currentDate={sample.today}
      currentTime={PREVIEW_TIME}
      featuredItem={sample.week.featuredItem}
      hasWeekItems
      shiftmates={oneShift ? NOBODY : sample.shiftmates}
      status="active"
      surface
      timing={sample.timing}
      weekDays={sample.week.weekDays}
    />
  );
}

function ClosedDuo() {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const { sample, greeting } = usePreviewHome();
  const [slotWidth, setSlotWidth] = useState(0);
  const [frameHeight, setFrameHeight] = useState(0);
  const width = Math.min(MAX_CLOSED_WIDTH, Math.round(slotWidth * CLOSED_WIDTH_RATIO));
  const scale = Math.max(0, (width - BEZEL * 2) / CLOSED.width);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.slot}
      testID="preview-duo-closed"
      onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) => setSlotWidth(layout.width)}
    >
      {width > 0 ? (
        <View
          style={[
            styles.frame,
            styles.closedFrame,
            {
              width,
              borderTopLeftRadius: CLOSED.hinge * scale + BEZEL,
              borderTopRightRadius: CLOSED.radius * scale + BEZEL,
            },
          ]}
          onLayout={({ nativeEvent: { layout } }) => setFrameHeight(layout.height)}
        >
          <View
            style={[
              styles.screen,
              {
                borderTopLeftRadius: CLOSED.hinge * scale,
                borderTopRightRadius: CLOSED.radius * scale,
              },
            ]}
          >
            <View
              style={[
                styles.virtual,
                { width: CLOSED.width, height: CLOSED.height, transform: [{ scale }] },
              ]}
            >
              <HomeGlassWash height={CLOSED.height} />
              <View
                style={[
                  styles.closedPane,
                  styles.pane,
                  { left: 0, width: CLOSED.width - DUO_COLUMN },
                ]}
              >
                <HomeGlassHeader
                  sideColumn
                  firstName={greeting.firstName}
                  greeting={greeting.greeting}
                  hours={sample.week.hours}
                  ownsStatusBar={false}
                  range={sample.week.range}
                  shiftCount={sample.week.entries.length}
                  todayDate={sample.today}
                  unreadCount={0}
                  onNextWeek={noop}
                  onPreviousWeek={noop}
                  onToday={noop}
                />
                <HeroCard />
                <UpcomingShiftsSection
                  items={sample.week.items}
                  onPressEntry={noop}
                  todayDate={sample.today}
                  weekDays={sample.week.weekDays}
                />
              </View>
              <DuoColumn
                camera
                wash
                height={CLOSED.height}
                tab="home"
                toolGroups={[["back"], ["forward"]]}
              />
            </View>
          </View>
          {frameHeight > 0 ? <PreviewFade bezel={BEZEL} height={frameHeight * FADE_SHARE} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    slot: {
      flex: 1,
      minHeight: 0,
      alignSelf: "stretch",
      alignItems: "center",
      justifyContent: "center",
    },
    frame: {
      borderWidth: BEZEL,
      borderColor: previewBezel(isDark),
      borderCurve: "continuous",
      overflow: "hidden",
      backgroundColor: mobileColors.background,
    },
    closedFrame: {
      flex: 1,
      alignSelf: "center",
      borderBottomWidth: 0,
    },
    screen: {
      flex: 1,
      overflow: "hidden",
      borderCurve: "continuous",
    },
    virtual: {
      position: "absolute",
      top: 0,
      left: 0,
      transformOrigin: "top left",
      backgroundColor: mobileColors.background,
    },
    // Closed, a pane is placed in the frame; open, `OpenDuoFrame` places it.
    closedPane: {
      position: "absolute",
      top: 0,
    },
    pane: {
      paddingTop: mobileSpace["2xl"],
      paddingHorizontal: GUTTER,
      gap: mobileSpace["2xl"],
    },
  });
