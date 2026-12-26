import { useContext, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { AppIcon } from "../../../../shared/components/AppIcon";
import { Text } from "../../../../shared/components/Text";
import type { AppIconName } from "../../../../shared/components/app-icons";
import { APP_TABS, type AppTab } from "../../../../shared/navigation/app-tabs";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import {
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
} from "../../../../shared/theme/tokens";
import { HomeGlassWash } from "../../../dashboard/components/HomeGlassWash";
import { getPreviewDevice } from "../../lib/preview-device";
import { PreviewGroundContext } from "./preview-ground";
import { transparent } from "./preview-home";
import { PreviewStatusIcons, StatusInkContext } from "./PreviewStatusIcons";

/** The frame's share of the slot's width, as the board draws it (316 of 420). */
const FRAME_WIDTH_RATIO = 0.75;
// Never wider than a large phone's own.
const MAX_PHONE_WIDTH = 440;
const PHONE_HEIGHT = 874;
const BEZEL = 8;
const BEZEL_COLOR = "#111827";
// On a dark page a black bezel would vanish; a lighter one keeps the device's edge in view.
const BEZEL_COLOR_DARK = "#3A3A40";

/** The device's bezel, seen against the page in either theme. */
export function previewBezel(isDark: boolean): string {
  return isDark ? BEZEL_COLOR_DARK : BEZEL_COLOR;
}
/** The share of the frame the fade covers at its foot. */
const FADE_SHARE = 0.24;
const device = getPreviewDevice();
// Each tab's meaning in the app's icon map, as the tab bar draws it.
const TAB_ICONS: Record<AppTab["name"], AppIconName> = {
  home: "home",
  team: "calendar",
  requests: "swap",
  people: "people",
  profile: "account",
};

// The iPhone Duo's inner screen, open and held wide, in points.
export const DUO_OPEN = { width: 951, height: 669, radius: 55 };
// The side column on the trailing edge, where the status bar, the page's
// buttons and the tab bar stand.
export const DUO_COLUMN = 64;
const DUO_BEZEL = 6;

/**
 * A phone standing on the page, showing one of the app's screens at the
 * phone's own size, set back to fit and fading into the page at its foot
 * (owner, 2026-12-22: no card behind it). `wash` draws Home's own colors
 * behind the screen, with a white status bar over them.
 */
export function PhoneFrame({
  children,
  wash = false,
  backdrop = null,
  clock = true,
  testID,
}: {
  children: ReactNode;
  wash?: boolean;
  /** Something of the screen's own behind it, such as a lock screen's wallpaper, under a white status bar. */
  backdrop?: ReactNode;
  /** A lock screen has its own big clock and none in the status bar. */
  clock?: boolean;
  testID?: string;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const window = useWindowDimensions();
  const screenWidth = Math.min(window.width, MAX_PHONE_WIDTH);
  const screenHeight =
    window.width > MAX_PHONE_WIDTH ? Math.max(window.height, PHONE_HEIGHT) : window.height;
  const [frameHeight, setFrameHeight] = useState(0);
  const frameWidth = Math.round(screenWidth * FRAME_WIDTH_RATIO);
  const scale = (frameWidth - BEZEL * 2) / screenWidth;
  const ground = useContext(PreviewGroundContext) ?? mobileColors.background;
  const android = device.kind === "android";
  const ink = wash || backdrop ? "#FFFFFF" : mobileColors.textPrimary;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(event: LayoutChangeEvent) => setFrameHeight(event.nativeEvent.layout.height)}
      pointerEvents="none"
      style={[
        styles.phone,
        {
          width: frameWidth,
          borderTopLeftRadius: frameWidth * device.frameRadius,
          borderTopRightRadius: frameWidth * device.frameRadius,
        },
      ]}
      testID={testID}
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
            styles.virtual,
            { width: screenWidth, height: screenHeight, transform: [{ scale }] },
          ]}
        >
          {wash ? <HomeGlassWash height={screenHeight} /> : null}
          {backdrop}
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
              style={[android ? styles.androidStatusTime : styles.iphoneStatusTime, { color: ink }]}
            >
              {clock ? device.time : ""}
            </Text>
            <View style={styles.cameraRow}>
              <View style={android ? styles.punchHole : styles.island} />
            </View>
            <StatusInkContext.Provider value={ink}>
              <PreviewStatusIcons kind={device.kind} />
            </StatusInkContext.Provider>
          </View>
          <View style={{ paddingTop: device.homeTop - device.statusBarHeight }}>{children}</View>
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

/** An iPhone Duo open and held wide, its screen drawn at its own size and set back to fit the slot. */
export function DuoScreen({ children, testID }: { children: ReactNode; testID?: string }) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const [slot, setSlot] = useState<{ width: number; height: number } | null>(null);
  const scale = slot
    ? Math.max(
        0,
        Math.min(
          (slot.width - DUO_BEZEL * 2) / DUO_OPEN.width,
          (slot.height - DUO_BEZEL * 2) / DUO_OPEN.height,
        ),
      )
    : 0;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.slot}
      testID={testID}
      onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) =>
        setSlot((was) =>
          was?.width === layout.width && was.height === layout.height
            ? was
            : { width: layout.width, height: layout.height },
        )
      }
    >
      {scale > 0 ? (
        <View
          style={[
            styles.duo,
            {
              width: DUO_OPEN.width * scale + DUO_BEZEL * 2,
              height: DUO_OPEN.height * scale + DUO_BEZEL * 2,
              borderRadius: DUO_OPEN.radius * scale + DUO_BEZEL,
            },
          ]}
        >
          <View style={[styles.screen, { borderRadius: DUO_OPEN.radius * scale }]}>
            <View
              style={[
                styles.virtual,
                { width: DUO_OPEN.width, height: DUO_OPEN.height, transform: [{ scale }] },
              ]}
            >
              {children}
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/**
 * An iPhone Duo open and held wide, standing whole on the page (owner,
 * 2026-12-22): the app's split as it draws it there, the list on the left and
 * the detail on the right, with the status bar, the page's buttons and the
 * tabs in the side column. No crease is drawn; the Duo's own fold is one.
 */
export function OpenDuoFrame({
  list,
  detail,
  tab,
  tools = [],
  wash = false,
}: {
  list: ReactNode;
  detail: ReactNode;
  /** Which tab is open. */
  tab: AppTab["name"];
  /** The page's own round buttons, at the top of the side column. */
  tools?: ReadonlyArray<"alerts" | "back" | "forward" | "search">;
  /** Home's colors behind the list half, with white over them. */
  wash?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const ink = wash ? "#FFFFFF" : mobileColors.textPrimary;
  const half = DUO_OPEN.width / 2;

  return (
    <DuoScreen testID="preview-duo-open">
      {wash ? <HomeGlassWash height={DUO_OPEN.height} /> : null}
      <View style={[styles.pane, { left: 0, width: half }]}>{list}</View>
      <View style={[styles.pane, { left: half, width: half - DUO_COLUMN }]}>{detail}</View>
      <View style={styles.column}>
        <Text allowFontScaling={false} style={[styles.time, { color: ink }]}>
          9:41
        </Text>
        <AppIcon color={ink} name="wifi" size={18} />
        {tools.length > 0 ? (
          <View style={[styles.tools, wash ? styles.toolsGlass : styles.toolsPlain]}>
            {tools.map((name) => (
              <AppIcon key={name} color={ink} name={name} size={20} />
            ))}
          </View>
        ) : null}
        <View style={styles.spacer} />
        {/* The tab bar's own symbols, the chosen one on its lens, as iOS draws it. */}
        <View style={[styles.tabs, isDark ? styles.tabsDark : null]}>
          {APP_TABS.map(({ name }) => (
            <View key={name} style={[styles.tab, name === tab ? styles.tabChosen : null]}>
              {name === tab && name === "requests" ? (
                // Requests' chosen symbol is its arrows on a filled disc.
                <View style={styles.tabDisc}>
                  <AppIcon color="#FFFFFF" name="swap" size={16} strong />
                </View>
              ) : (
                <AppIcon
                  color={name === tab ? mobileColors.brand : mobileColors.textPrimary}
                  filled={name === tab}
                  name={TAB_ICONS[name]}
                  size={24}
                />
              )}
            </View>
          ))}
        </View>
      </View>
    </DuoScreen>
  );
}

const createStyles = (mobileColors: MobileColors, isDark: boolean) =>
  StyleSheet.create({
    phone: {
      flex: 1,
      minHeight: 0,
      alignSelf: "center",
      borderWidth: BEZEL,
      borderBottomWidth: 0,
      borderColor: previewBezel(isDark),
      borderCurve: "continuous",
      overflow: "hidden",
      backgroundColor: mobileColors.background,
    },
    slot: {
      flex: 1,
      minHeight: 0,
      alignSelf: "stretch",
      alignItems: "center",
      justifyContent: "center",
    },
    duo: {
      borderWidth: DUO_BEZEL,
      borderColor: previewBezel(isDark),
      borderCurve: "continuous",
      overflow: "hidden",
      backgroundColor: mobileColors.background,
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
    iphoneStatusTime: mobileTextWeighted("cardTitle", "semibold"),
    androidStatusTime: mobileTextWeighted("cardTitle", "regular"),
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
    fade: {
      position: "absolute",
      left: -BEZEL,
      right: -BEZEL,
      bottom: 0,
    },
    pane: {
      position: "absolute",
      top: 0,
      bottom: 0,
      overflow: "hidden",
    },
    column: {
      position: "absolute",
      top: 0,
      right: 0,
      width: DUO_COLUMN,
      height: DUO_OPEN.height,
      alignItems: "center",
      gap: mobileSpace.md,
      paddingTop: mobileSpace.xl,
      paddingBottom: mobileSpace.xl,
    },
    time: mobileTextWeighted("cardTitle", "semibold"),
    tools: {
      width: 44,
      borderRadius: 22,
      paddingVertical: mobileSpace.md,
      gap: mobileSpace.lg,
      alignItems: "center",
    },
    toolsGlass: {
      backgroundColor: "rgba(255, 255, 255, 0.24)",
    },
    toolsPlain: {
      backgroundColor: mobileColors.surfaceSecondary,
    },
    spacer: {
      flex: 1,
    },
    tabs: {
      width: 52,
      borderRadius: 26,
      padding: mobileSpace.xs,
      gap: mobileSpace.xs,
      alignItems: "center",
      backgroundColor: "rgba(255, 255, 255, 0.92)",
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: "rgba(0, 0, 0, 0.12)",
      shadowColor: "#000000",
      shadowOpacity: 0.08,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 2 },
    },
    tabsDark: {
      backgroundColor: "rgba(44, 44, 48, 0.92)",
      borderColor: "rgba(255, 255, 255, 0.14)",
    },
    tab: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    tabDisc: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: mobileColors.brand,
    },
    tabChosen: {
      backgroundColor: isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.07)",
    },
  });
