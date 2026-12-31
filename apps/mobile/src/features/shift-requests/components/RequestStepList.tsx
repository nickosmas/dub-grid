import type { ShiftRequestStep } from "@dubgrid/domain";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";

/** Each step a finished request took, with who took it and when. */
export function RequestStepList({ steps }: { steps: readonly ShiftRequestStep[] }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <View style={styles.steps}>
      {steps.map((step, index) => (
        <View key={`${index}-${step.title}`} accessible style={styles.step}>
          <View style={styles.mark}>
            <View
              style={[
                styles.dot,
                {
                  backgroundColor: step.changedShifts
                    ? mobileColors.successText
                    : mobileColors.textSubtle,
                },
              ]}
            />
            {index < steps.length - 1 ? <View style={styles.line} /> : null}
          </View>
          <View style={styles.text}>
            <Text style={styles.title}>{step.title}</Text>
            <Text style={styles.when}>{step.when}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    steps: {
      paddingTop: mobileSpace.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: mobileColors.border,
    },
    step: {
      flexDirection: "row",
      gap: mobileSpace.md,
    },
    mark: {
      width: 10,
      alignItems: "center",
    },
    dot: {
      width: 10,
      height: 10,
      marginTop: mobileSpace.sm,
      borderRadius: 5,
    },
    line: {
      flex: 1,
      width: 2,
      marginTop: mobileSpace.xs,
      backgroundColor: mobileColors.border,
    },
    text: {
      flex: 1,
      minWidth: 0,
      paddingBottom: mobileSpace.md,
    },
    title: {
      ...mobileTextWeighted("rowTitle", "regular"),
      color: mobileColors.textPrimary,
    },
    when: {
      ...mobileText.body,
      color: mobileColors.textMuted,
    },
  });
