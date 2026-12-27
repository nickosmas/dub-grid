import { useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { GlassSkyProvider, washGlassTint } from "../../../../shared/layout/GlassSky";
import { AppIcon } from "../../../../shared/components/AppIcon";
import { Text } from "../../../../shared/components/Text";
import type { AppIconName } from "../../../../shared/components/app-icons";
import { getSplitLayout } from "../../../../shared/layout/split-layout";
import { APP_TABS, type AppTab } from "../../../../shared/navigation/app-tabs";
import { useIsDarkMode, useMobileColors } from "../../../../shared/providers/ThemeModeProvider";
import {
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
} from "../../../../shared/theme/tokens";
import { HomeGlassWash } from "../../../dashboard/components/HomeGlassWash";
import { getPreviewDevice } from "../../lib/preview-device";
import { PreviewFade } from "./PreviewFade";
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
const FADE_SHARE = 0.2;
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
// buttons and the tab bar stand: the inset iOS gives pages there.
export const DUO_COLUMN = 84;
// What stands in the column is centred this far from the screen's edge.
const COLUMN_CENTRE = 48;
const CAPSULE = 48;
// Its first item, the time or the closed Duo's camera, starts this far down.
const COLUMN_TOP = 29;
// The list's width beside the detail, as the app splits the open Duo.
export const DUO_LIST_WIDTH =
  getSplitLayout({ width: DUO_OPEN.width, height: DUO_OPEN.height, hinge: "fullyOpen" })
    ?.listWidth ?? DUO_OPEN.width / 2;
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
      {frameHeight > 0 ? <PreviewFade bezel={BEZEL} height={frameHeight * FADE_SHARE} /> : null}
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
  header,
  list,
  detail,
  tab,
  toolGroups = [],
  wash = false,
}: {
  /** Home's one header, across both halves and above them. */
  header?: ReactNode;
  list: ReactNode;
  detail: ReactNode;
  /** Which tab is open. */
  tab: AppTab["name"];
  /** The page's own buttons under the status bar, each group in a capsule of its own. */
  toolGroups?: ReadonlyArray<ReadonlyArray<DuoTool>>;
  /** Home's colors behind the list half, with white over them. */
  wash?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);

  return (
    <DuoScreen testID="preview-duo-open">
      {wash ? <HomeGlassWash height={DUO_OPEN.height} /> : null}
      <View style={styles.duoPage}>
        <GlassSkyProvider value={wash ? washGlassTint(null, isDark) : null}>
          {header}
        </GlassSkyProvider>
        <View style={styles.duoPanes}>
          <View style={styles.duoList}>{list}</View>
          <View style={[styles.duoDetail, wash ? null : styles.duoDetailRuled]}>{detail}</View>
        </View>
      </View>
      <DuoColumn height={DUO_OPEN.height} tab={tab} toolGroups={toolGroups} wash={wash} />
    </DuoScreen>
  );
}

type DuoTool = "alerts" | "back" | "forward";

/**
 * The Duo's trailing column, the same open and closed: the status bar, the
 * page's own buttons and the tab bar, where iOS stands them.
 */
export function DuoColumn({
  height,
  tab,
  toolGroups = [],
  wash = false,
  camera = false,
}: {
  /** The screen's height, in points. */
  height: number;
  tab: AppTab["name"];
  /** The page's own buttons under the status bar, each group in a capsule of its own. */
  toolGroups?: ReadonlyArray<ReadonlyArray<DuoTool>>;
  /** Over Home's colors, with a white status bar. */
  wash?: boolean;
  /** The closed Duo's outer camera, above the status bar. */
  camera?: boolean;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const styles = useMemo(() => createStyles(mobileColors, isDark), [mobileColors, isDark]);
  const ink = wash ? "#FFFFFF" : mobileColors.textPrimary;
  return (
    <View style={[styles.column, { height: height - COLUMN_TOP }]}>
      {camera ? <View style={styles.camera} /> : null}
      <Text allowFontScaling={false} style={[styles.time, { color: ink }]}>
        9:41
      </Text>
      <DuoStatusRing ink={ink} />
      {toolGroups.map((group) => (
        <View key={group[0]} style={[styles.tools, wash ? styles.toolsGlass : styles.toolsPlain]}>
          {group.map((name) => (
            <View key={name} style={styles.tool}>
              <AppIcon color={wash ? "#FFFFFF" : mobileColors.textPrimary} name={name} size={22} />
            </View>
          ))}
        </View>
      ))}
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
  );
}

/** The Duo's status in its side column: Wi-Fi inside the battery's ring, the signal's dots under it. */
function DuoStatusRing({ ink }: { ink: string }) {
  return (
    <View style={ring.box}>
      <Svg height={44} style={StyleSheet.absoluteFill} viewBox="0 0 44 44" width={44}>
        <Path
          d="M6.4 31 A18 18 0 1 1 37.6 31"
          fill="none"
          stroke={ink}
          strokeLinecap="round"
          strokeWidth={3}
        />
        {[12.5, 18.8, 25.2, 31.5].map((x, index) => (
          <Circle
            key={x}
            cx={x}
            cy={index === 0 || index === 3 ? 37 : 39.5}
            fill={ink}
            fillOpacity={0.35}
            r={2}
          />
        ))}
      </Svg>
      <AppIcon color={ink} name="wifi" size={18} />
    </View>
  );
}

const ring = StyleSheet.create({
  box: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});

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
    duoPage: {
      width: DUO_OPEN.width - DUO_COLUMN,
      height: DUO_OPEN.height,
    },
    duoPanes: {
      flex: 1,
      minHeight: 0,
      flexDirection: "row",
    },
    duoList: {
      width: DUO_LIST_WIDTH,
      overflow: "hidden",
    },
    duoDetail: {
      flex: 1,
      minWidth: 0,
      overflow: "hidden",
    },
    // Every page but Home rules its two halves apart.
    duoDetailRuled: {
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: mobileColors.borderSubtle,
    },
    column: {
      position: "absolute",
      top: COLUMN_TOP,
      right: 0,
      width: COLUMN_CENTRE * 2,
      alignItems: "center",
      gap: mobileSpace.md,
      paddingBottom: mobileSpace["2xl"],
    },
    camera: {
      width: 37,
      height: 37,
      borderRadius: 18.5,
      backgroundColor: "#000000",
      marginBottom: mobileSpace.xs,
    },
    time: { ...mobileTextWeighted("cardTitle", "semibold"), marginBottom: -mobileSpace.sm },
    tools: {
      width: CAPSULE,
      borderRadius: CAPSULE / 2,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isDark ? "rgba(255, 255, 255, 0.2)" : "rgba(255, 255, 255, 0.5)",
    },
    tool: {
      height: 50,
      alignItems: "center",
      justifyContent: "center",
    },
    // Liquid Glass in the color it takes from Home's top.
    toolsGlass: {
      backgroundColor: washGlassTint(null, isDark),
    },
    toolsPlain: {
      backgroundColor: mobileColors.surfaceSecondary,
    },
    spacer: {
      flex: 1,
    },
    tabs: {
      width: CAPSULE,
      borderRadius: CAPSULE / 2,
      height: APP_TABS.length * 50 + 12,
      alignItems: "center",
      justifyContent: "center",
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
      height: 50,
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
