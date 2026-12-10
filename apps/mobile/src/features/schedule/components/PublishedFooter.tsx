import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileSpace,
  mobileText,
  mobileTypography,
  type MobileColors,
} from "../../../shared/theme/tokens";

const ICON = 18;
const BADGE = 13;
// The ring is the badge's border, drawn in the card's color around the disc.
const RING = 2;
const BADGE_OUTER = BADGE + RING * 2;
const BADGE_OVERHANG = Math.round(BADGE / 3) + RING;

/** "Dec 3, 10:31 AM" in the organization's time zone; the year and zone are left out. */
export function formatPublishedFooterTime(value: string, timeZone?: string | null): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  // Two formats joined here: Hermes writes "Dec 9 at 9:33 AM" for the
  // combined format, and its formatToParts leaves out the time.
  const zone = timeZone ?? "UTC";
  const day = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: zone,
  }).format(date);
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: zone,
  }).format(date);
  return `${day}, ${time}`;
}

/**
 * The last line of the shift card: when the day was published and, when the
 * organization lets this viewer see it (item 46f), who published it.
 */
export function PublishedFooter({
  publishedAt,
  publishedByName,
  timeZone,
  ruled = true,
}: {
  publishedAt: string;
  publishedByName: string | null;
  timeZone?: string | null;
  /** Off where it stands alone, with nothing above to part it from. */
  ruled?: boolean;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const when = formatPublishedFooterTime(publishedAt, timeZone);
  if (!when) return null;

  return (
    <View
      accessible
      accessibilityLabel={`Published ${when}${publishedByName ? ` by ${publishedByName}` : ""}`}
      style={[styles.footer, ruled && styles.ruled]}
      testID="shift-detail-published-footer"
    >
      <View style={styles.icon}>
        <Svg
          fill="none"
          height={ICON}
          stroke={mobileColors.textSubtle}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.8}
          viewBox="0 0 24 24"
          width={ICON}
        >
          <Path d="M8 2v4" />
          <Path d="M16 2v4" />
          <Rect height={18} rx={2} width={18} x={3} y={4} />
          <Path d="M3 10h18" />
        </Svg>
        <View style={styles.badge}>
          <Svg
            fill="none"
            height={8}
            stroke="#FFFFFF"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={4}
            viewBox="0 0 24 24"
            width={8}
          >
            <Path d="M20 6 9 17l-5-5" />
          </Svg>
        </View>
      </View>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.text}>
        {`Published ${when}`}
        {publishedByName ? (
          <>
            {" by "}
            <Text style={styles.name}>{publishedByName}</Text>
          </>
        ) : null}
      </Text>
    </View>
  );
}

function createStyles(mobileColors: MobileColors) {
  return StyleSheet.create({
    ruled: {
      borderTopWidth: 1,
      borderTopColor: mobileColors.borderSubtle,
      paddingTop: mobileSpace.md,
    },
    footer: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
    },
    icon: {
      width: ICON,
      height: ICON,
      marginLeft: 1,
    },
    badge: {
      position: "absolute",
      right: -BADGE_OVERHANG,
      bottom: -BADGE_OVERHANG,
      width: BADGE_OUTER,
      height: BADGE_OUTER,
      borderRadius: BADGE_OUTER / 2,
      borderWidth: RING,
      borderColor: mobileColors.surface,
      backgroundColor: mobileColors.success,
      alignItems: "center",
      justifyContent: "center",
    },
    text: {
      flex: 1,
      minWidth: 0,
      ...mobileText.meta,
      color: mobileColors.textSubtle,
    },
    // Nested in `text`, so it inherits the size and only moves the weight up.
    name: {
      fontFamily: mobileTypography.fontFamily.semibold,
    },
  });
}
