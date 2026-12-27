import { useMemo, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { smoothGradient } from "@dubgrid/design-tokens";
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

import {
  DUO_OPEN,
  DuoScreen,
  PhoneFrame,
} from "../../onboarding/components/previews/PreviewFrames";

const APP_ICON = require("../../../../assets/images/icon.png");

// The picture is drawn at one size whatever the text setting, as a picture
// is. A picture of the iPhone lock screen, so its colors are the system's own in
// either theme rather than the app's tokens: the blue wallpaper, frosted
// notification cards and their ink.
const WALLPAPER = smoothGradient(["#1E3A8A", "#2563EB", "#8FB0F8"], [0, 0.5, 1]);
const CARD_FILL = "rgba(255, 255, 255, 0.72)";
const CARD_INK = "#1C1C1E";
const CARD_TIME_INK = "rgba(60, 60, 67, 0.85)";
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
      body: "Now Evening Shift · 3:30 PM - 11:00 PM (7.5 hrs), was Day Shift · 7:00 AM - 3:30 PM (8.5 hrs)",
      when: "now",
    },
    {
      title: "Pickup request approved",
      body: "The schedule now shows the change.",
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
  heldWide = false,
}: {
  today: string;
  approvesRequests: boolean;
  /** On an iPhone Duo opened out: the lock screen held wide, in an open Duo. */
  heldWide?: boolean;
}) {
  const notifications = useMemo(
    () => buildSampleNotifications(today, approvesRequests),
    [approvesRequests, today],
  );
  const now = new Date();
  const clock = `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
  const wallpaper = (
    <LinearGradient
      colors={WALLPAPER.colors}
      end={{ x: 0.6, y: 1 }}
      locations={WALLPAPER.locations}
      start={{ x: 0.4, y: 0 }}
      style={StyleSheet.absoluteFill}
    />
  );
  const time = (
    <View style={styles.clock}>
      <Text allowFontScaling={false} style={styles.date}>
        {longDate(today, { weekday: "long", month: "long", day: "numeric" })}
      </Text>
      <Text allowFontScaling={false} style={styles.time}>
        {clock}
      </Text>
    </View>
  );
  const cards = notifications.map((notification) => (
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
  ));

  // A device standing on the page, never a card (owner, 2026-12-22).
  if (heldWide) {
    return (
      <DuoScreen testID="notifications-lock-duo">
        {wallpaper}
        <View style={[styles.wideHalf, styles.wideClock]}>
          <View style={styles.wideClockScale}>{time}</View>
        </View>
        <View style={[styles.wideHalf, styles.wideCards]}>{cards}</View>
      </DuoScreen>
    );
  }
  return (
    <PhoneFrame backdrop={wallpaper} clock={false} testID="notifications-lock-phone">
      <View style={styles.phone}>
        {time}
        {cards}
      </View>
    </PhoneFrame>
  );
}

const styles = StyleSheet.create({
  phone: {
    paddingTop: mobileSpace["4xl"],
    paddingHorizontal: mobileSpace.md,
    gap: mobileSpace.sm,
  },
  wideHalf: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: DUO_OPEN.width / 2,
    justifyContent: "center",
  },
  wideClock: {
    left: 0,
  },
  // The open Duo's lock screen draws its clock across most of the left half.
  wideClockScale: {
    transform: [{ scale: 2 }],
  },
  wideCards: {
    left: DUO_OPEN.width / 2,
    paddingLeft: mobileSpace["2xl"],
    paddingRight: mobileSpace["5xl"],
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
