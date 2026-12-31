import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import type { z } from "zod";
import type { shiftChangeSchema } from "@dubgrid/contracts";
import {
  formatScheduleTimeValue,
  formatShiftChangeHours,
  isNewShiftChange,
  isRemovedShiftChange,
} from "@dubgrid/schedule-core";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  MAX_FONT_SCALE,
  mobileRadii,
  mobileSheetCard,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";

export type ShiftChange = z.infer<typeof shiftChangeSchema>;
type ShiftChangeSide = ShiftChange["before"];
type ShiftChangeItem = ShiftChangeSide["items"][number];
type TextPart = ShiftChangeItem["title"][number];

const LABEL_TEXT = { shift1: "Shift 1", shift2: "Shift 2", absence: "Absence" } as const;

function hoursText(minutes: number): string {
  return formatShiftChangeHours(minutes);
}

function sideHeading(heading: string, side: ShiftChangeSide): string {
  return side.totalMinutes != null ? `${heading} · ${hoursText(side.totalMinutes)}` : heading;
}

const SEPARATOR = " · ";

/**
 * The detail as lines, split where the model joins its fields: the times
 * with their hours on one line, the focus area on the next, so a narrow row
 * never breaks a name in two.
 */
function detailLines(parts: TextPart[]): TextPart[][] {
  const lines: TextPart[][] = [[]];
  for (const part of parts) {
    if (part.text === SEPARATOR) lines.push([]);
    else lines[lines.length - 1]!.push(part);
  }
  return lines.filter((line) => line.length > 0);
}

function Parts({
  parts,
  style,
  changedStyle,
}: {
  parts: TextPart[];
  style: object;
  changedStyle: object;
}) {
  return (
    <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={style}>
      {parts.map((part, index) => (
        <Text key={index} style={part.changed ? changedStyle : undefined}>
          {part.text}
        </Text>
      ))}
    </Text>
  );
}

function ItemLines({
  item,
  styles,
  highlight,
  showStatus,
}: {
  item: ShiftChangeItem;
  styles: ReturnType<typeof createStyles>;
  highlight: boolean;
  showStatus: boolean;
}) {
  const changedStyle = highlight ? styles.changed : styles.unchanged;
  return (
    <View style={styles.item}>
      {item.breakBefore ? (
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.breakLine}>
          {`Break · ${hoursText(item.breakBefore.minutes)}, ${formatScheduleTimeValue(item.breakBefore.start)} - ${formatScheduleTimeValue(item.breakBefore.end)}`}
        </Text>
      ) : null}
      <View style={styles.itemHeader}>
        {item.label ? (
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.itemLabel}>
            {LABEL_TEXT[item.label]}
          </Text>
        ) : null}
        {showStatus && (item.status === "added" || item.status === "removed") ? (
          <View style={item.status === "added" ? styles.addedTag : styles.removedTag}>
            <Text
              fit="compact"
              style={item.status === "added" ? styles.addedTagText : styles.removedTagText}
            >
              {item.status === "added" ? "New" : "Removed"}
            </Text>
          </View>
        ) : null}
      </View>
      <Parts parts={item.title} style={styles.itemTitle} changedStyle={changedStyle} />
      {detailLines(item.detail).map((line, index) => (
        <Parts key={index} parts={line} style={styles.itemDetail} changedStyle={changedStyle} />
      ))}
    </View>
  );
}

function SideItems({
  side,
  styles,
  highlight,
  showStatus = true,
}: {
  side: ShiftChangeSide;
  styles: ReturnType<typeof createStyles>;
  highlight: boolean;
  showStatus?: boolean;
}) {
  return (
    <View style={styles.items}>
      {side.items.map((item, index) => (
        <ItemLines
          key={index}
          item={item}
          styles={styles}
          highlight={highlight}
          showStatus={showStatus}
        />
      ))}
    </View>
  );
}

function accessibleSummary(change: ShiftChange): string {
  const side = (heading: string, value: ShiftChangeSide) =>
    `${heading}: ${value.items.map((item) => item.plain).join("; ")}`;
  if (isNewShiftChange(change)) return side("New", change.after);
  if (isRemovedShiftChange(change)) return side("Removed", change.before);
  return [side("Before", change.before), side("After", change.after)].join(". ");
}

/**
 * A shift change as Before and After headings, every field that tells the two
 * apart, the changed ones marked (item 46d). The web's ShiftChangeCard,
 * stacked for a phone.
 */
export function ShiftChangeCard({ change }: { change: ShiftChange }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  if (change.kind === "none") return null;
  if (isNewShiftChange(change)) {
    return (
      <View accessibilityLabel={accessibleSummary(change)} style={styles.card}>
        <View style={styles.side}>
          <Text fit="fixed" style={[styles.heading, styles.afterHeading]}>
            {sideHeading("New", change.after)}
          </Text>
          <SideItems side={change.after} styles={styles} highlight showStatus={false} />
        </View>
      </View>
    );
  }
  if (isRemovedShiftChange(change)) {
    return (
      <View accessibilityLabel={accessibleSummary(change)} style={styles.card}>
        <View style={styles.side}>
          <Text fit="fixed" style={[styles.heading, styles.removedHeading]}>
            {sideHeading("Removed", change.before)}
          </Text>
          <SideItems side={change.before} styles={styles} highlight={false} showStatus={false} />
        </View>
      </View>
    );
  }
  return (
    <View accessibilityLabel={accessibleSummary(change)} style={styles.card}>
      <View style={styles.side}>
        <Text fit="fixed" style={styles.heading}>
          {sideHeading("Before", change.before)}
        </Text>
        <SideItems side={change.before} styles={styles} highlight={false} />
      </View>
      <View style={[styles.side, styles.afterSide]}>
        <Text fit="fixed" style={[styles.heading, styles.afterHeading]}>
          {sideHeading("After", change.after)}
        </Text>
        <SideItems side={change.after} styles={styles} highlight />
      </View>
    </View>
  );
}

function createStyles(colors: MobileColors) {
  return StyleSheet.create({
    card: {
      ...mobileSheetCard(colors),
      borderRadius: mobileRadii.card,
      borderCurve: "continuous",
      overflow: "hidden",
    },
    side: {
      gap: mobileSpace.xs,
      paddingHorizontal: mobileSpace.lg,
      paddingVertical: mobileSpace.md,
    },
    afterSide: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSubtle,
    },
    heading: {
      ...mobileTextWeighted("meta", "semibold"),
      color: colors.textMuted,
    },
    afterHeading: {
      color: colors.brandText,
    },
    removedHeading: {
      color: colors.dangerText,
    },
    items: {
      gap: mobileSpace.sm,
    },
    item: {
      gap: mobileSpace.xs,
    },
    itemHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.xs,
    },
    itemLabel: {
      ...mobileText.caption,
      color: colors.textSecondary,
    },
    itemTitle: {
      ...mobileText.bodyStrong,
      color: colors.textPrimary,
    },
    itemDetail: {
      ...mobileText.body,
      color: colors.textSecondary,
    },
    changed: {
      color: colors.controlSecondaryFg,
      backgroundColor: colors.brandSoft,
    },
    unchanged: {},
    breakLine: {
      ...mobileText.caption,
      color: colors.textMuted,
    },
    addedTag: {
      borderRadius: mobileRadii.pill,
      backgroundColor: colors.successSoft,
      paddingHorizontal: mobileSpace.xs,
    },
    removedTag: {
      borderRadius: mobileRadii.pill,
      backgroundColor: colors.dangerSoft,
      paddingHorizontal: mobileSpace.xs,
    },
    addedTagText: {
      ...mobileText.badge,
      color: colors.successText,
    },
    removedTagText: {
      ...mobileText.badge,
      color: colors.dangerText,
    },
  });
}
