import { useContext, useMemo, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "../../../../shared/components/Text";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import {
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
} from "../../../../shared/theme/tokens";
import { DuoHomeWeek, HomeGlassGreeting } from "../../../dashboard/components/HomeGlassHeader";
import { HomeGlassWash } from "../../../dashboard/components/HomeGlassWash";
import { MeHeroCard, UpcomingShiftsSection } from "../../../schedule/components/MyScheduleSections";
import { PreviewGroundContext } from "./preview-ground";
import { transparent, usePreviewHome } from "./preview-home";
import { PREVIEW_TIME } from "./sample-data";

// The iPhone Duo's screens, in points: open and held wide, and closed.
const OPEN = { width: 951, height: 669, radius: 55 };
const CLOSED = { width: 466, height: 678, hinge: 8, radius: 59 };
// The side column on the trailing edge, where the status bar, the bell, the
// arrows and the tab bar stand.
const COLUMN = 64;
const BEZEL = 6;
const BEZEL_COLOR = "#111827";
// The closed frame's share of the slot's width, as the phone's is.
const CLOSED_WIDTH_RATIO = 0.75;
const MAX_CLOSED_WIDTH = 330;
const FADE_SHARE = 0.24;
const TABS = [
  "home",
  "calendar-outline",
  "swap-horizontal",
  "people-outline",
  "person-circle-outline",
] as const;
const noop = () => undefined;

/**
 * Home on an iPhone Duo, for the tour on one: open, the week on the left and
 * the shift on the right with the fold between; closed, the outer screen with
 * its rounded trailing corners, fading at the foot as the phone does. Both
 * keep the side column with the status bar, the bell, the arrows and the tabs.
 */
export function DuoHomePreview({ open }: { open: boolean }) {
  return open ? <OpenDuo /> : <ClosedDuo />;
}

function OpenDuo() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const [slot, setSlot] = useState<{ width: number; height: number } | null>(null);
  const fit = slot ? fitOpen(slot) : null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.slot}
      testID="preview-duo-open"
      onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) =>
        setSlot((was) =>
          was?.width === layout.width && was.height === layout.height
            ? was
            : { width: layout.width, height: layout.height },
        )
      }
    >
      {fit ? (
        <View
          style={[
            styles.frame,
            {
              width: fit.width,
              height: fit.height,
              borderRadius: OPEN.radius * fit.scale + BEZEL,
            },
          ]}
        >
          <View style={[styles.screen, { borderRadius: OPEN.radius * fit.scale }]}>
            <View
              style={[
                styles.virtual,
                { width: OPEN.width, height: OPEN.height, transform: [{ scale: fit.scale }] },
              ]}
            >
              <HomeGlassWash height={OPEN.height} />
              <OpenHome styles={styles} />
              <SideColumn height={OPEN.height} styles={styles} />
            </View>
          </View>
          <LinearGradient
            colors={[
              "rgba(15, 23, 42, 0)",
              "rgba(15, 23, 42, 0.16)",
              "rgba(255, 255, 255, 0.24)",
              "rgba(255, 255, 255, 0)",
            ]}
            end={{ x: 1, y: 0.5 }}
            start={{ x: 0, y: 0.5 }}
            style={[styles.crease, { left: fit.width / 2 - 13 * fit.scale, width: 26 * fit.scale }]}
          />
        </View>
      ) : null}
    </View>
  );
}

/** The open Duo's frame at the most the slot holds, its fold on the slot's middle. */
function fitOpen(slot: { width: number; height: number }) {
  const byWidth = (slot.width - BEZEL * 2) / OPEN.width;
  const byHeight = (slot.height - BEZEL * 2) / OPEN.height;
  const scale = Math.max(0, Math.min(byWidth, byHeight));
  return {
    scale,
    width: OPEN.width * scale + BEZEL * 2,
    height: OPEN.height * scale + BEZEL * 2,
  };
}

function OpenHome({ styles }: { styles: ReturnType<typeof createStyles> }) {
  const { sample, greeting } = usePreviewHome();
  return (
    <>
      <View style={[styles.pane, { left: 0, width: OPEN.width / 2 }]}>
        <HomeGlassGreeting
          oneLine
          firstName={greeting.firstName}
          greeting={greeting.greeting}
          ownsStatusBar={false}
          todayDate={sample.today}
        />
        <DuoHomeWeek
          hours={sample.week.hours}
          range={sample.week.range}
          shiftCount={sample.week.entries.length}
          todayDate={sample.today}
        />
        <UpcomingShiftsSection
          items={sample.week.items}
          onPressEntry={noop}
          todayDate={sample.today}
          weekDays={sample.week.weekDays}
        />
      </View>
      <View
        style={[
          styles.pane,
          styles.detailPane,
          { left: OPEN.width / 2, width: OPEN.width / 2 - COLUMN },
        ]}
      >
        <HeroCard />
      </View>
    </>
  );
}

function HeroCard() {
  const { sample } = usePreviewHome();
  return (
    <MeHeroCard
      currentDate={sample.today}
      currentTime={PREVIEW_TIME}
      featuredItem={sample.week.featuredItem}
      hasWeekItems
      shiftmates={sample.shiftmates}
      status="active"
      surface
      timing={sample.timing}
      weekDays={sample.week.weekDays}
    />
  );
}

function ClosedDuo() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { sample, greeting } = usePreviewHome();
  const [slotWidth, setSlotWidth] = useState(0);
  const [frameHeight, setFrameHeight] = useState(0);
  const ground = useContext(PreviewGroundContext) ?? mobileColors.background;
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
              <View style={[styles.pane, { left: 0, width: CLOSED.width - COLUMN }]}>
                <HomeGlassGreeting
                  firstName={greeting.firstName}
                  greeting={greeting.greeting}
                  ownsStatusBar={false}
                  todayDate={sample.today}
                />
                <DuoHomeWeek
                  hours={sample.week.hours}
                  range={sample.week.range}
                  shiftCount={sample.week.entries.length}
                  todayDate={sample.today}
                />
                <HeroCard />
              </View>
              <SideColumn camera height={CLOSED.height} styles={styles} />
            </View>
          </View>
          {frameHeight > 0 ? (
            <LinearGradient
              colors={[transparent(ground), ground]}
              end={{ x: 0.5, y: 1 }}
              start={{ x: 0.5, y: 0 }}
              style={[styles.fade, { height: frameHeight * FADE_SHARE }]}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** The trailing column: the status bar, the bell, the week's arrows and the tabs. */
function SideColumn({
  height,
  camera = false,
  styles,
}: {
  height: number;
  /** The closed Duo's outer camera, above the status bar. */
  camera?: boolean;
  styles: ReturnType<typeof createStyles>;
}) {
  const isDark = useIsDarkMode();
  const mobileColors = useMobileColors();
  return (
    <View style={[styles.column, { height }]}>
      {camera ? <View style={styles.camera} /> : null}
      <Text allowFontScaling={false} style={styles.time}>
        9:41
      </Text>
      <Ionicons color="#FFFFFF" name="wifi" size={18} />
      <View style={[styles.glass, styles.round]}>
        <Ionicons color="#FFFFFF" name="notifications-outline" size={22} />
      </View>
      <View style={[styles.glass, styles.arrows]}>
        <Ionicons color="#FFFFFF" name="chevron-back" size={20} />
        <Ionicons color="#FFFFFF" name="chevron-forward" size={20} />
      </View>
      <View style={styles.spacer} />
      <View style={[styles.tabs, isDark ? styles.tabsDark : null]}>
        {TABS.map((name, index) => (
          <Ionicons
            key={name}
            color={index === 0 ? mobileColors.brand : mobileColors.textPrimary}
            name={name}
            size={22}
          />
        ))}
      </View>
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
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
      borderColor: BEZEL_COLOR,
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
    pane: {
      position: "absolute",
      top: 0,
      paddingTop: mobileSpace.xl,
      paddingHorizontal: mobileSpace.xl,
      gap: mobileSpace.lg,
    },
    detailPane: {
      paddingTop: mobileSpace["5xl"],
    },
    crease: {
      position: "absolute",
      top: 0,
      bottom: 0,
    },
    column: {
      position: "absolute",
      top: 0,
      right: 0,
      width: COLUMN,
      alignItems: "center",
      gap: mobileSpace.md,
      paddingTop: mobileSpace.xl,
      paddingBottom: mobileSpace.xl,
    },
    camera: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: "#000000",
      marginBottom: mobileSpace.xs,
    },
    time: {
      ...mobileTextWeighted("cardTitle", "semibold"),
      color: "#FFFFFF",
    },
    glass: {
      backgroundColor: "rgba(255, 255, 255, 0.24)",
      alignItems: "center",
      justifyContent: "center",
    },
    round: {
      width: 44,
      height: 44,
      borderRadius: 22,
    },
    arrows: {
      width: 44,
      borderRadius: 22,
      paddingVertical: mobileSpace.md,
      gap: mobileSpace.lg,
    },
    spacer: {
      flex: 1,
    },
    tabs: {
      width: 48,
      borderRadius: 24,
      paddingVertical: mobileSpace.lg,
      gap: mobileSpace.xl,
      alignItems: "center",
      backgroundColor: "rgba(255, 255, 255, 0.9)",
    },
    tabsDark: {
      backgroundColor: "rgba(44, 44, 48, 0.9)",
    },
    fade: {
      position: "absolute",
      left: -BEZEL,
      right: -BEZEL,
      bottom: 0,
    },
  });
