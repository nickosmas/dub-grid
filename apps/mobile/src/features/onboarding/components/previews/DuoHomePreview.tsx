import { useContext, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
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
import { AppIcon } from "../../../../shared/components/AppIcon";
import { OpenDuoFrame, previewBezel } from "./PreviewFrames";

// The iPhone Duo's outer screen, closed, in points.
const CLOSED = { width: 466, height: 678, hinge: 8, radius: 59 };
// The side column on the trailing edge, where the status bar, the bell, the
// arrows and the tab bar stand.
const COLUMN = 64;
const BEZEL = 6;
// The closed frame's share of the slot's width, as the phone's is.
const CLOSED_WIDTH_RATIO = 0.75;
const MAX_CLOSED_WIDTH = 330;
const FADE_SHARE = 0.24;
const TABS = ["home", "calendar", "swap", "people", "account"] as const;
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
      detail={
        <DuoPane detail>
          <HeroCard />
        </DuoPane>
      }
      list={<DuoHomeList />}
      tab="home"
      tools={["alerts", "back", "forward"]}
    />
  );
}

/** One half of the open Duo, padded as the app pads its panes. */
export function DuoPane({ children, detail = false }: { children: ReactNode; detail?: boolean }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  return <View style={[styles.pane, detail && styles.detailPane]}>{children}</View>;
}

/** Home's left half on the open Duo: the greeting, the week's hours and its days. */
export function DuoHomeList() {
  const { sample, greeting } = usePreviewHome();
  return (
    <DuoPane>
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
    </DuoPane>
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
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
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
              <View
                style={[styles.closedPane, styles.pane, { left: 0, width: CLOSED.width - COLUMN }]}
              >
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
      <AppIcon color="#FFFFFF" name="wifi" size={18} />
      <View style={[styles.glass, styles.round]}>
        <AppIcon color="#FFFFFF" name="alerts" size={22} />
      </View>
      <View style={[styles.glass, styles.arrows]}>
        <AppIcon color="#FFFFFF" name="back" size={20} />
        <AppIcon color="#FFFFFF" name="forward" size={20} />
      </View>
      <View style={styles.spacer} />
      <View style={[styles.tabs, isDark ? styles.tabsDark : null]}>
        {TABS.map((name, index) => (
          <AppIcon
            key={name}
            color={index === 0 ? mobileColors.brand : mobileColors.textPrimary}
            filled={index === 0}
            name={name}
            size={22}
          />
        ))}
      </View>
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
      paddingTop: mobileSpace.xl,
      paddingHorizontal: mobileSpace.xl,
      gap: mobileSpace.lg,
    },
    // Fills its half, so a page's answers can stand at its foot.
    detailPane: {
      flex: 1,
      paddingTop: mobileSpace["5xl"],
      paddingBottom: mobileSpace.xl,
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
