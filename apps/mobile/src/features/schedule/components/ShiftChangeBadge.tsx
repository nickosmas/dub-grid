import { StyleSheet, View } from "react-native";
import { changeTagColors } from "@dubgrid/design-tokens";
import type { MobileScheduleEntry } from "@dubgrid/contracts";
import { Text } from "../../../shared/components/Text";
import {
  mobilePillOverflow,
  mobileRadii,
  mobileSpace,
  mobileTextWeighted,
} from "../../../shared/theme/tokens";

type ShiftChange = NonNullable<MobileScheduleEntry["change"]>;

export const SHIFT_CHANGE_LABELS: Record<ShiftChange["kind"], string> = {
  deleted: "Removed",
  modified: "Changed",
  new: "New",
};

/**
 * The status word for a published change, or null when there is nothing to
 * say: a raw `new` from a period's first publication is the baseline, not an
 * addition.
 */
export function getShiftChangeLabel(change: MobileScheduleEntry["change"]): string | null {
  return change && (change.kind !== "new" || change.isNewAddition)
    ? SHIFT_CHANGE_LABELS[change.kind]
    : null;
}

/**
 * The one change pill, wherever a shift's change shows: green New, amber
 * Changed, red Removed in web Home's fills, the same in both themes and on
 * the hero, so each change reads as its own color. A job keeps its own
 * outlined pill beside it.
 */
export function ShiftChangeBadge({ change }: { change: MobileScheduleEntry["change"] }) {
  const label = getShiftChangeLabel(change);

  if (!change || !label) {
    return null;
  }

  const colors = changeTagColors[change.kind];

  return (
    <View
      accessibilityLabel={`Shift ${label.toLowerCase()}`}
      style={[styles.badge, mobilePillOverflow.displayContainer, { backgroundColor: colors.fill }]}
    >
      <Text
        fit="compact"
        style={[styles.label, mobilePillOverflow.displayText, { color: colors.ink }]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: mobileRadii.pill,
    paddingHorizontal: mobileSpace.md,
    paddingVertical: mobileSpace.xs,
  },
  label: {
    ...mobileTextWeighted("meta", "semibold"),
    textTransform: "none",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
});
