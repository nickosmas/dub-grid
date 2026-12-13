import { useMemo, useState } from "react";
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "../../../../shared/components/Text";
import { getScreenGutter } from "../../../../shared/components/screen-layout";
import { useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import {
  mobileSpace,
  mobileSpacing,
  mobileTextWeighted,
  type MobileColors,
} from "../../../../shared/theme/tokens";
import { HomeGlassHeader } from "../../../dashboard/components/HomeGlassHeader";
import { HomeGlassWash } from "../../../dashboard/components/HomeGlassWash";
import { MeHeroCard, UpcomingShiftsSection } from "../../../schedule/components/MyScheduleSections";
import { getHeroTiming } from "../../../schedule/lib/scheduleScreenHelpers";
import { useInvitedFirstName } from "../../lib/invited-first-name";
import { getPreviewDevice, type PreviewDeviceChrome } from "../../lib/preview-device";
import { getTourGreeting } from "../../lib/tour-greeting";
import {
  PREVIEW_SHIFTMATES,
  PREVIEW_TIME,
  buildPreviewHomeWeek,
  buildPreviewScheduleEntry,
  getPreviewToday,
} from "./sample-data";

/** The frame's share of the screen's width, as the board draws it (316 of 420). */
const FRAME_WIDTH_RATIO = 0.75;
const BEZEL = 8;
const BEZEL_COLOR = "#111827";
/** The share of the frame the fade covers at its foot. */
const FADE_SHARE = 0.24;
const noop = () => undefined;
const device = getPreviewDevice();

function transparent(color: string): string {
  const hex = color.replace("#", "");
  if (hex.length !== 6) return "rgba(0, 0, 0, 0)";
  const channel = (start: number) => parseInt(hex.slice(start, start + 2), 16);
  return `rgba(${channel(0)}, ${channel(2)}, ${channel(4)}, 0)`;
}

/**
 * Home in a phone frame: its top drawn live (today, the greeting for the
 * hour, the bell, this week's hours with its arrows) over the real shift card
 * and Your week list, at a sample week, fading out at the foot. The greeting
 * names someone only when the app was opened from their invite.
 */
/** The status bar of the phone the tour runs on: an iPhone's island, or Android's punch-hole camera. */
function PreviewStatusBar({
  device,
  styles,
}: {
  device: PreviewDeviceChrome;
  styles: ReturnType<typeof createStyles>;
}) {
  const android = device.kind === "android";
  return (
    <View
      testID={`preview-status-bar-${device.kind}`}
      style={[
        styles.statusBar,
        { height: device.statusBarHeight },
        android ? styles.androidStatusBar : styles.iphoneStatusBar,
      ]}
    >
      <Text
        allowFontScaling={false}
        style={android ? styles.androidStatusTime : styles.iphoneStatusTime}
      >
        {device.time}
      </Text>
      <View style={styles.cameraRow}>
        <View style={android ? styles.punchHole : styles.island} />
      </View>
      {android ? (
        <View style={styles.statusIcons}>
          <MaterialIcons color="#FFFFFF" name="network-wifi" size={15} />
          <MaterialIcons color="#FFFFFF" name="signal-cellular-4-bar" size={15} />
          <MaterialIcons color="#FFFFFF" name="battery-full" size={16} />
        </View>
      ) : (
        <View style={styles.statusIcons}>
          <Ionicons color="#FFFFFF" name="cellular" size={16} />
          <Ionicons color="#FFFFFF" name="wifi" size={16} />
          <Ionicons color="#FFFFFF" name="battery-full" size={22} />
        </View>
      )}
    </View>
  );
}

export function HomePhonePreview() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [frameHeight, setFrameHeight] = useState(0);

  const sample = useMemo(() => {
    const today = getPreviewToday();
    const week = buildPreviewHomeWeek(today);
    const featured = week.featuredItem;
    return {
      today,
      week,
      timing: featured
        ? getHeroTiming(
            featured.entry,
            featured.segment.startTime,
            featured.segment.endTime,
            "active",
            today,
            PREVIEW_TIME,
          )
        : null,
      shiftmates: PREVIEW_SHIFTMATES.map(([id, name]) =>
        buildPreviewScheduleEntry(id, name, today),
      ),
    };
  }, []);
  const invitedFirstName = useInvitedFirstName();
  const greeting = useMemo(
    () => getTourGreeting(sample.today, new Date().getHours(), invitedFirstName),
    [sample.today, invitedFirstName],
  );

  const frameWidth = Math.round(windowWidth * FRAME_WIDTH_RATIO);
  const scale = (frameWidth - BEZEL * 2) / windowWidth;
  const gutter = getScreenGutter();

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event: LayoutChangeEvent) => setFrameHeight(event.nativeEvent.layout.height)}
      pointerEvents="none"
      style={[
        styles.frame,
        {
          width: frameWidth,
          borderTopLeftRadius: frameWidth * device.frameRadius,
          borderTopRightRadius: frameWidth * device.frameRadius,
        },
      ]}
    >
      <View
        style={[
          styles.screen,
          {
            borderTopLeftRadius: frameWidth * device.screenRadius,
            borderTopRightRadius: frameWidth * device.screenRadius,
          },
        ]}
      >
        <View
          style={[
            styles.virtualScreen,
            { width: windowWidth, height: windowHeight, transform: [{ scale }] },
          ]}
        >
          <HomeGlassWash height={windowHeight} />
          <PreviewStatusBar device={device} styles={styles} />
          <View
            style={{
              paddingTop: device.homeTop - device.statusBarHeight,
              paddingHorizontal: gutter,
            }}
          >
            <View style={styles.homeHeader}>
              <HomeGlassHeader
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
            </View>
            <View style={styles.mePage}>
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
              <UpcomingShiftsSection
                items={sample.week.items}
                onPressEntry={noop}
                todayDate={sample.today}
                weekDays={sample.week.weekDays}
              />
            </View>
          </View>
        </View>
      </View>
      {frameHeight > 0 ? (
        <LinearGradient
          colors={[transparent(mobileColors.background), mobileColors.background]}
          end={{ x: 0.5, y: 1 }}
          start={{ x: 0.5, y: 0 }}
          style={[styles.fade, { height: frameHeight * FADE_SHARE }]}
        />
      ) : null}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    frame: {
      flex: 1,
      minHeight: 0,
      alignSelf: "center",
      borderWidth: BEZEL,
      borderBottomWidth: 0,
      borderColor: BEZEL_COLOR,
      borderCurve: "continuous",
      overflow: "hidden",
      backgroundColor: mobileColors.background,
    },
    screen: {
      flex: 1,
      overflow: "hidden",
      borderCurve: "continuous",
    },
    virtualScreen: {
      position: "absolute",
      top: 0,
      left: 0,
      transformOrigin: "top left",
      backgroundColor: mobileColors.background,
    },
    statusBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    iphoneStatusBar: {
      paddingLeft: mobileSpace["5xl"],
      paddingRight: mobileSpace["3xl"],
      paddingTop: mobileSpace.sm,
    },
    androidStatusBar: {
      paddingHorizontal: mobileSpace["2xl"],
    },
    iphoneStatusTime: {
      ...mobileTextWeighted("cardTitle", "semibold"),
      color: "#FFFFFF",
    },
    androidStatusTime: {
      ...mobileTextWeighted("cardTitle", "regular"),
      color: "#FFFFFF",
    },
    cameraRow: {
      position: "absolute",
      top: mobileSpace.md,
      left: 0,
      right: 0,
      alignItems: "center",
    },
    island: {
      width: 120,
      height: 35,
      borderRadius: 18,
      backgroundColor: "#000000",
    },
    punchHole: {
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: "#000000",
    },
    statusIcons: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.xs,
    },
    homeHeader: {
      marginBottom: mobileSpacing.sectionGap,
    },
    mePage: {
      gap: mobileSpace["2xl"],
      paddingTop: mobileSpace.sm,
    },
    fade: {
      position: "absolute",
      left: -BEZEL,
      right: -BEZEL,
      bottom: 0,
    },
  });
