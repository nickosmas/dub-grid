import { useMemo, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "../../../shared/components/Text";
import {
  mobileHomeGlass,
  mobileSpace,
  mobileTextWeighted,
  mobileText,
} from "../../../shared/theme/tokens";
import {
  addDaysToIsoDate,
  formatCompactScheduleDate,
  getScheduleRangeForDate,
} from "../../schedule/lib/schedule";

const APP_ICON = require("../../../../assets/images/icon.png");

// The picture is drawn at one size whatever the text setting, as a picture
// is. A picture of the iPhone lock screen, so its colors are the system's own in
// either theme rather than the app's tokens: the blue wallpaper, frosted
// notification cards and their ink.
const WALLPAPER = ["#1E3A8A", "#2563EB", "#8FB0F8"] as const;
const CARD_FILL = "rgba(255, 255, 255, 0.72)";
const CARD_INK = "#1C1C1E";
const CARD_TIME_INK = "rgba(60, 60, 67, 0.7)";
const CLOCK_INK = "rgba(255, 255, 255, 0.92)";

type SampleNotification = { title: string; body: string; when: string };

function longDate(isoDate: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
    new Date(`${isoDate}T00:00:00.000Z`),
  );
}

/**
 * Three notifications as they would arrive, in DubGrid's real alert wording:
 * a changed shift, an answered request, and a published schedule, or for
 * someone who approves requests, one waiting on them.
 */
export function buildSampleNotifications(
  today: string,
  approvesRequests: boolean,
): SampleNotification[] {
  const tomorrow = formatCompactScheduleDate(addDaysToIsoDate(today, 1));
  const periodStart = getScheduleRangeForDate(today).startDate;
  const period = `${longDate(periodStart, { month: "long", day: "numeric" })} - ${longDate(
    addDaysToIsoDate(periodStart, 13),
    { month: "long", day: "numeric" },
  )}`;
  return [
    {
      title: `Your schedule for ${tomorrow} changed`,
      body: `${tomorrow}: Day Shift · 7:00 AM - 3:30 PM (8.5 hrs) → Evening Shift · 3:30 PM - 11:00 PM (7.5 hrs)`,
      when: "now",
    },
    {
      title: "Request approved",
      body: "Your pickup request has been approved.",
      when: "20m ago",
    },
    approvesRequests
      ? {
          title: "Pickup request to approve",
          body: "Eli Hart sent a pickup request.",
          when: "1h ago",
        }
      : {
          title: "Schedule updated",
          body: `Maria Lopez published the schedule for ${period}. Open the schedule to see your shifts.`,
          when: "1h ago",
        },
  ];
}

/**
 * The lock screen the step promises: what turning notifications on brings.
 * Taller than its room, on a small phone or a closed iPhone Duo, it is drawn
 * smaller whole.
 */
export function NotificationsLockScreen({
  today,
  approvesRequests,
  maxHeight = null,
}: {
  today: string;
  approvesRequests: boolean;
  maxHeight?: number | null;
}) {
  const [height, setHeight] = useState<number | null>(null);
  const scale = height && maxHeight ? Math.min(1, maxHeight / height) : 1;
  const notifications = useMemo(
    () => buildSampleNotifications(today, approvesRequests),
    [approvesRequests, today],
  );
  const now = new Date();
  const clock = `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.screen, { transform: [{ scale }] }]}
      onLayout={({ nativeEvent: { layout } }) => setHeight(layout.height)}
    >
      <LinearGradient
        colors={WALLPAPER}
        end={{ x: 0.6, y: 1 }}
        start={{ x: 0.4, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.clock}>
        <Text allowFontScaling={false} style={styles.date}>
          {longDate(today, { weekday: "long", month: "long", day: "numeric" })}
        </Text>
        <Text allowFontScaling={false} style={styles.time}>
          {clock}
        </Text>
      </View>
      {notifications.map((notification) => (
        <View key={notification.title} style={styles.card}>
          <Image source={APP_ICON} style={styles.icon} />
          <View style={styles.copy}>
            <View style={styles.titleRow}>
              <Text allowFontScaling={false} numberOfLines={1} style={styles.title}>
                {notification.title}
              </Text>
              <Text allowFontScaling={false} style={styles.when}>
                {notification.when}
              </Text>
            </View>
            <Text allowFontScaling={false} numberOfLines={2} style={styles.body}>
              {notification.body}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    width: "100%",
    maxWidth: 372,
    alignSelf: "center",
    borderRadius: 28,
    borderCurve: "continuous",
    overflow: "hidden",
    paddingTop: mobileSpace["2xl"],
    paddingHorizontal: mobileSpace.md,
    paddingBottom: mobileSpace.md,
    gap: mobileSpace.sm,
  },
  clock: {
    alignItems: "center",
    marginBottom: mobileSpace.md,
  },
  date: {
    ...mobileTextWeighted("body", "semibold"),
    color: CLOCK_INK,
  },
  time: {
    ...mobileHomeGlass.type.clock,
    color: CLOCK_INK,
  },
  card: {
    flexDirection: "row",
    gap: mobileSpace.md,
    paddingVertical: mobileSpace.md,
    paddingHorizontal: mobileSpace.md,
    borderRadius: 22,
    borderCurve: "continuous",
    backgroundColor: CARD_FILL,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 9,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    gap: mobileSpace.sm,
  },
  title: {
    ...mobileTextWeighted("body", "semibold"),
    lineHeight: 19,
    flex: 1,
    color: CARD_INK,
  },
  when: {
    ...mobileText.meta,
    color: CARD_TIME_INK,
  },
  body: {
    ...mobileText.body,
    lineHeight: 19,
    color: CARD_INK,
  },
});
