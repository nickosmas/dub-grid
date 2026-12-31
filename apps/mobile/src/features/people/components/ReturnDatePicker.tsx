import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { formatReturnDate } from "@dubgrid/domain";
import {
  addMonthsToIsoDate,
  buildScheduleMonthDays,
  formatDate,
  getScheduleMonthStartDate,
} from "@dubgrid/schedule-core";
import { Button } from "../../../shared/components/Button";
import { Text } from "../../../shared/components/Text";
import { hapticSelection } from "../../../shared/lib/haptics";
import { IS_NATIVE_LIST } from "../../../shared/lib/native-list";
import { DisclosureChevron } from "../../../shared/motion/DisclosureChevron";
import { HAS_NATIVE_DATE_CALENDAR, NativeDateCalendar } from "./NativeDateCalendar";
import { useIsDarkMode, useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";
import { useCardSurface } from "../../../shared/theme/useCardSurface";
import { AppIcon } from "../../../shared/components/AppIcon";

export const RETURN_DATE_HINT = "Leave it empty to mark them active yourself.";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const DAY_SIZE = 36;

/** One month of days to pick a return date from; days outside `minDate` to `maxDate` are off. */
export function ReturnDateCalendar({
  value,
  minDate,
  maxDate = null,
  onChange,
}: {
  value: string | null;
  /** The earliest return date (YYYY-MM-DD), the organization's tomorrow. */
  minDate: string;
  /** The latest day offered (YYYY-MM-DD), such as a year ahead for a planned start. */
  maxDate?: string | null;
  onChange: (date: string) => void;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const cardSurface = useCardSurface();
  const styles = useMemo(
    () => createStyles(mobileColors, isDark, cardSurface),
    [cardSurface, isDark, mobileColors],
  );
  const [month, setMonth] = useState(() => getScheduleMonthStartDate(value ?? minDate));
  const browseMonth = (direction: -1 | 1) => {
    hapticSelection();
    setMonth(addMonthsToIsoDate(month, direction));
  };
  const weeks = useMemo(() => buildScheduleMonthDays(month, value ?? ""), [month, value]);
  const canGoBack = month > getScheduleMonthStartDate(minDate);
  const canGoForward = !maxDate || month < getScheduleMonthStartDate(maxDate);
  const monthLabel = formatDate(month, { month: "long", year: "numeric" });

  return (
    <View style={styles.calendar}>
      <View style={styles.monthRow}>
        <Pressable
          accessibilityLabel="Previous month"
          accessibilityRole="button"
          accessibilityState={{ disabled: !canGoBack }}
          disabled={!canGoBack}
          hitSlop={8}
          onPress={() => browseMonth(-1)}
          style={[styles.monthButton, !canGoBack && styles.dayDisabled]}
        >
          <AppIcon color={mobileColors.textSecondary} name="back" size={20} />
        </Pressable>
        <Text fit="fixed" style={styles.monthLabel}>
          {monthLabel}
        </Text>
        <Pressable
          accessibilityLabel="Next month"
          accessibilityRole="button"
          accessibilityState={{ disabled: !canGoForward }}
          disabled={!canGoForward}
          hitSlop={8}
          onPress={() => browseMonth(1)}
          style={[styles.monthButton, !canGoForward && styles.dayDisabled]}
        >
          <AppIcon color={mobileColors.textSecondary} name="forward" size={20} />
        </Pressable>
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((weekday, index) => (
          <Text fit="fixed" key={index} style={styles.weekday}>
            {weekday}
          </Text>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]?.date} style={styles.week}>
          {week.map((day) => {
            const disabled = day.date < minDate || (maxDate !== null && day.date > maxDate);
            return (
              <Pressable
                accessibilityLabel={`Choose ${formatReturnDate(day.date, { weekday: true })}`}
                accessibilityRole="button"
                accessibilityState={{ disabled, selected: day.isSelected }}
                disabled={disabled}
                key={day.date}
                onPress={() => {
                  hapticSelection();
                  onChange(day.date);
                }}
                style={styles.daySlot}
              >
                <View
                  style={[
                    styles.day,
                    day.isSelected && styles.daySelected,
                    (disabled || !day.isCurrentMonth) && styles.dayDisabled,
                  ]}
                >
                  <Text
                    fit="fixed"
                    style={[styles.dayText, day.isSelected && styles.dayTextSelected]}
                  >
                    {day.dayLabel}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/**
 * The optional Return date field: the chosen day, the calendar under it while
 * open, and a way to leave it empty.
 */
export function ReturnDateField({
  value,
  minDate,
  maxDate = null,
  onChange,
  disabled = false,
  initiallyOpen = false,
  label = "Return date",
  emptyLabel = "No return date",
  hint = RETURN_DATE_HINT,
}: {
  value: string | null;
  minDate: string;
  /** The latest day offered; Starts and Last day stop a year ahead. */
  maxDate?: string | null;
  onChange: (date: string | null) => void;
  disabled?: boolean;
  initiallyOpen?: boolean;
  /** The field's name; Starts for a planned Away's first day (51g1). */
  label?: string;
  /** What shows with no date, and the button that clears it. */
  emptyLabel?: string;
  hint?: string | null;
}) {
  const mobileColors = useMobileColors();
  const isDark = useIsDarkMode();
  const cardSurface = useCardSurface();
  const styles = useMemo(
    () => createStyles(mobileColors, isDark, cardSurface),
    [cardSurface, isDark, mobileColors],
  );
  const [open, setOpen] = useState(initiallyOpen);
  const shown = value ? formatReturnDate(value, { weekday: true }) : emptyLabel;
  const accessibilityLabel = value ? `${label}, ${shown}` : `${label}, none`;

  if (IS_NATIVE_LIST) {
    // Picking a day closes the calendar under the row (owner, 2026-10-31).
    const pick = (date: string) => {
      onChange(date);
      setOpen(false);
    };
    // A grouped-list row as Calendar's event editor draws a date: the name on
    // the leading edge, the day in a gray capsule on the trailing edge that
    // turns the tint while its calendar is open under it, in the same card,
    // and the hint as the group's footer (owner, 2026-10-31).
    return (
      <View style={styles.field}>
        <View style={styles.iosCard}>
          <Pressable
            accessibilityLabel={accessibilityLabel}
            accessibilityRole="button"
            accessibilityState={{ disabled, expanded: open }}
            disabled={disabled}
            onPress={() => {
              // The system calendar always shows a chosen day, so opening an
              // empty row picks the first day offered, as turning on a date
              // in Reminders does; the clear row under it sets it back.
              if (HAS_NATIVE_DATE_CALENDAR && !open && !value) onChange(minDate);
              setOpen((current) => !current);
            }}
            style={styles.iosRow}
          >
            <Text style={styles.iosLabel}>{label}</Text>
            <View style={styles.iosValuePill}>
              <Text
                fit="compact"
                style={[
                  styles.fieldValue,
                  styles.iosValue,
                  !value && styles.fieldPlaceholder,
                  open && styles.iosValueOpen,
                ]}
              >
                {shown}
              </Text>
            </View>
          </Pressable>
          {open ? (
            <View style={styles.iosCalendar}>
              {HAS_NATIVE_DATE_CALENDAR ? (
                <NativeDateCalendar
                  maxDate={maxDate}
                  minDate={minDate}
                  onChange={pick}
                  value={value}
                />
              ) : (
                <ReturnDateCalendar
                  maxDate={maxDate}
                  minDate={minDate}
                  onChange={pick}
                  value={value}
                />
              )}
            </View>
          ) : null}
          {open && value ? (
            // Clearing is a row of the list in the tint, as an iOS list's
            // actions are, and closes the calendar with the date.
            <Pressable
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => {
                onChange(null);
                setOpen(false);
              }}
              style={({ pressed }) => [styles.iosClearRow, pressed && styles.iosClearPressed]}
            >
              <Text style={styles.iosClearLabel}>{emptyLabel}</Text>
            </Pressable>
          ) : null}
        </View>
        {hint ? <Text style={[styles.hint, styles.iosHint]}>{hint}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen((current) => !current)}
        style={styles.fieldShell}
      >
        <AppIcon color={mobileColors.textSubtle} name="calendar" size={18} />
        <Text fit="compact" style={[styles.fieldValue, !value && styles.fieldPlaceholder]}>
          {shown}
        </Text>
        <DisclosureChevron color={mobileColors.textSubtle} open={open} size={18} />
      </Pressable>
      {open ? (
        <>
          <ReturnDateCalendar
            maxDate={maxDate}
            minDate={minDate}
            onChange={(date) => onChange(date)}
            value={value}
          />
          {value ? (
            <Button
              compact
              disabled={disabled}
              inline
              label={emptyLabel}
              onPress={() => onChange(null)}
              tone="plain"
            />
          ) : null}
        </>
      ) : null}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function createStyles(mobileColors: MobileColors, isDark: boolean, cardSurface: ViewStyle) {
  return StyleSheet.create({
    calendar: {
      gap: mobileSpace.xs,
    },
    monthRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: mobileSpace.xs,
    },
    monthButton: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
    },
    monthLabel: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    week: {
      flexDirection: "row",
    },
    weekday: {
      ...mobileTextWeighted("meta", "medium"),
      flex: 1,
      color: mobileColors.textSubtle,
      textAlign: "center",
    },
    daySlot: {
      flex: 1,
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    day: {
      width: DAY_SIZE,
      height: DAY_SIZE,
      borderRadius: DAY_SIZE / 2,
      alignItems: "center",
      justifyContent: "center",
    },
    daySelected: {
      backgroundColor: mobileColors.buttonPrimaryBg,
    },
    dayDisabled: {
      opacity: 0.35,
    },
    dayText: {
      ...mobileTextWeighted("rowTitle", "medium"),
      color: mobileColors.textPrimary,
    },
    dayTextSelected: {
      color: mobileColors.textInverse,
    },
    field: {
      gap: mobileSpace.sm,
    },
    fieldLabel: {
      ...mobileTextWeighted("meta", "medium"),
      color: mobileColors.textSubtle,
    },
    fieldShell: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.sm,
      minHeight: 48,
      paddingHorizontal: mobileSpace.md,
      backgroundColor: mobileColors.surfaceSecondary,
      borderColor: mobileColors.borderSubtle,
      borderRadius: mobileRadii.control,
      borderWidth: 1,
    },
    fieldValue: {
      ...mobileTextWeighted("body", "regular"),
      flex: 1,
      color: mobileColors.textPrimary,
    },
    fieldPlaceholder: {
      color: mobileColors.textSubtle,
    },
    hint: {
      ...mobileTextWeighted("meta", "regular"),
      color: mobileColors.textSubtle,
    },
    iosCard: {
      backgroundColor: mobileColors.surface,
      borderRadius: mobileRadii.card,
      overflow: "hidden",
      ...cardSurface,
    },
    iosRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      minHeight: 52,
      paddingHorizontal: 16,
      paddingVertical: mobileSpace.sm,
    },
    iosLabel: {
      ...mobileTextWeighted("body", "regular"),
      flex: 1,
      color: mobileColors.textPrimary,
    },
    iosValuePill: {
      backgroundColor: mobileColors.controlNeutralBg,
      borderRadius: mobileRadii.control,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.xs,
    },
    iosValue: {
      flex: 0,
    },
    iosValueOpen: {
      color: mobileColors.brandText,
    },
    iosCalendar: {
      borderTopColor: mobileColors.borderSubtle,
      borderTopWidth: StyleSheet.hairlineWidth,
      marginLeft: 16,
      paddingRight: 16,
      paddingVertical: mobileSpace.sm,
    },
    iosClearRow: {
      borderTopColor: mobileColors.borderSubtle,
      borderTopWidth: StyleSheet.hairlineWidth,
      justifyContent: "center",
      marginLeft: 16,
      minHeight: 48,
      paddingRight: 16,
    },
    iosClearPressed: {
      opacity: 0.5,
    },
    iosClearLabel: {
      ...mobileTextWeighted("body", "regular"),
      color: mobileColors.brandText,
    },
    // The group's footer: inset to the rows' text, at the system's footnote size.
    iosHint: {
      ...mobileTextWeighted("meta", "regular"),
      paddingHorizontal: 16,
    },
  });
}
