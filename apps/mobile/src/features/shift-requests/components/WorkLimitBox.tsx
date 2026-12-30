import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { bannerIconColor } from "@dubgrid/design-tokens";
import {
  parseLocalDateKey,
  workLimitDayText,
  workLimitSentences,
  workLimitTitle,
} from "@dubgrid/schedule-core";
import { AppIcon } from "../../../shared/components/AppIcon";
import { AppText } from "../../../shared/components/AppText";
import { PersonAvatar } from "../../../shared/components/PersonAvatar";
import { Pressable } from "../../../shared/components/Pressable";
import { ToneSymbol } from "../../../shared/components/ToneSymbol";
import type { WorkLimitRow } from "../lib/request-action-feedback";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSpace,
  mobileTypography,
  type MobileColors,
} from "../../../shared/theme/tokens";

const FACE_SIZE = 32;
const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const FULL_DATE = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric",
});

type Days = WorkLimitRow["days"];

/** Each day's hours, a row of seven for each week. */
function DayHours({ days }: { days: Days }) {
  const styles = useStyles();
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, week) =>
    days.slice(week * 7, week * 7 + 7),
  );
  return (
    <View style={styles.weeks}>
      {weeks.map((week) => (
        <View key={week[0].dateKey} style={styles.week}>
          {week.map(({ dateKey, hours }) => {
            const date = parseLocalDateKey(dateKey);
            const { shown, spoken } = workLimitDayText(hours);
            return (
              <View
                key={dateKey}
                accessible
                accessibilityLabel={`${FULL_DATE.format(date)}: ${spoken}`}
                style={styles.day}
              >
                <AppText fit="fixed" tone="muted" variant="caption">
                  {`${WEEKDAY.format(date).slice(0, 2)} ${date.getDate()}`}
                </AppText>
                <View style={[styles.hours, hours == null ? styles.off : styles.on]}>
                  <AppText
                    fit="fixed"
                    tone={hours == null ? "muted" : "primary"}
                    variant={hours == null ? "caption" : "micro"}
                  >
                    {shown}
                  </AppText>
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function PersonRow({ person }: { person: WorkLimitRow }) {
  const [open, setOpen] = useState(false);
  const mobileColors = useMobileColors();
  const styles = useStyles();
  const isSelf = person.name === "You";
  const [first] = workLimitSentences(person.breaks, isSelf);
  if (!first) return null;
  // "They go into overtime." takes the same verbs as "You go".
  const rest = workLimitSentences(person.breaks, true).slice(1);
  const canOpen = person.days.length > 0;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open, disabled: !canOpen }}
        disabled={!canOpen}
        onPress={() => setOpen((current) => !current)}
        style={styles.person}
      >
        <PersonAvatar
          avatarColor={person.avatarColor}
          id={person.employeeId}
          name={person.fullName ?? person.name}
          size={FACE_SIZE}
        />
        <View style={styles.sentences}>
          <AppText variant="meta">
            <AppText style={styles.strong} variant="meta">
              {person.name}
            </AppText>{" "}
            {first.does}
          </AppText>
          <AppText tone="muted" variant="meta">
            {first.when}
          </AppText>
          {rest.map(({ does, when }) => (
            <View key={does}>
              <AppText variant="meta">{`${isSelf ? "You" : "They"} ${does}`}</AppText>
              <AppText tone="muted" variant="meta">
                {when}
              </AppText>
            </View>
          ))}
        </View>
        {canOpen ? (
          <AppIcon color={mobileColors.textMuted} name={open ? "up" : "down"} size={16} />
        ) : null}
      </Pressable>
      {open ? <DayHours days={person.days} /> : null}
    </View>
  );
}

/**
 * Everyone an approval leaves past 40 hours or five days, in one amber box: a
 * row each, opening to their hours for each day. The counterpart of web's
 * `WorkLimitBox`. It warns and never blocks.
 */
export function WorkLimitBox({ people }: { people: WorkLimitRow[] }) {
  const styles = useStyles();
  const iconColor = bannerIconColor("warning", useIsDarkMode() ? "dark" : "light");
  if (people.length === 0) return null;
  return (
    <View style={styles.box}>
      <View style={styles.title}>
        <ToneSymbol color={iconColor} size={18} tone="warning" />
        <AppText style={styles.strong} variant="meta">
          {workLimitTitle(people.length)}
        </AppText>
      </View>
      {people.map((person) => (
        <PersonRow key={person.employeeId} person={person} />
      ))}
    </View>
  );
}

function useStyles() {
  const mobileColors = useMobileColors();
  return useMemo(() => createStyles(mobileColors), [mobileColors]);
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    box: {
      backgroundColor: mobileColors.warningSoft,
      borderRadius: mobileRadii.control,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.md,
    },
    title: { alignItems: "center", flexDirection: "row", gap: mobileSpace.sm },
    person: {
      alignItems: "center",
      flexDirection: "row",
      gap: mobileSpace.sm,
      minHeight: 48,
      paddingVertical: mobileSpace.sm,
    },
    sentences: { flex: 1 },
    weeks: { gap: mobileSpace.sm, paddingTop: mobileSpace.xs },
    week: { flexDirection: "row", gap: mobileSpace.xs },
    day: { alignItems: "center", flex: 1, gap: mobileSpace.xs },
    hours: {
      alignItems: "center",
      alignSelf: "stretch",
      borderRadius: 6,
      height: 32,
      justifyContent: "center",
    },
    on: { backgroundColor: mobileColors.surface },
    off: { borderColor: mobileColors.textSubtle, borderStyle: "dashed", borderWidth: 1 },
    strong: { fontFamily: mobileTypography.fontFamily.semibold },
  });
