import { useContext, useMemo, useState } from "react";
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "../../../../shared/components/Text";
import { getScreenGutter, hasSideColumn } from "../../../../shared/components/screen-layout";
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
import { PreviewGroundContext } from "./preview-ground";
import { getPreviewDevice, type PreviewDeviceChrome } from "../../lib/preview-device";
import { PreviewStatusIcons } from "./PreviewStatusIcons";
import { transparent, usePreviewHome } from "./preview-home";
import { DuoHomePreview } from "./DuoHomePreview";
import { useSplitLayout } from "../../../../shared/layout/SplitView";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PREVIEW_TIME } from "./sample-data";

/** The frame's share of the screen's width, as the board draws it (316 of 420). */
const FRAME_WIDTH_RATIO = 0.75;
// Never wider than a large phone's own: on an iPhone Duo the frame is still a
// phone's, not the open screen stretched into one.
const MAX_PHONE_WIDTH = 440;
const PHONE_HEIGHT = 874;
const BEZEL = 8;
const BEZEL_COLOR = "#111827";
/** The share of the frame the fade covers at its foot. */
const FADE_SHARE = 0.24;
const noop = () => undefined;
const device = getPreviewDevice();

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
      <PreviewStatusIcons kind={device.kind} />
    </View>
  );
}

/**
 * Home in a frame of the device the tour runs on: an iPhone or an Android
 * phone, or on an iPhone Duo the Duo itself, open or closed as it is held.
 */
export function HomePhonePreview() {
  const split = useSplitLayout();
  const insets = useSafeAreaInsets();
  if (split) return <DuoHomePreview open />;
  if (hasSideColumn(insets)) return <DuoHomePreview open={false} />;
  return <PhoneHomePreview />;
}

function PhoneHomePreview() {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const window = useWindowDimensions();
  const windowWidth = Math.min(window.width, MAX_PHONE_WIDTH);
  const windowHeight =
    window.width > MAX_PHONE_WIDTH ? Math.max(window.height, PHONE_HEIGHT) : window.height;
  const [frameHeight, setFrameHeight] = useState(0);
  const { sample, greeting } = usePreviewHome();

  const frameWidth = Math.round(windowWidth * FRAME_WIDTH_RATIO);
  const scale = (frameWidth - BEZEL * 2) / windowWidth;
  const gutter = getScreenGutter();
  const ground = useContext(PreviewGroundContext) ?? mobileColors.background;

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
          colors={[transparent(ground), ground]}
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
