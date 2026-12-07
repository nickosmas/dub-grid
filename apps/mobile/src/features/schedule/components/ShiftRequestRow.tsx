import Ionicons from "@expo/vector-icons/Ionicons";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import type { MobileShiftRequest } from "@dubgrid/contracts";
import { describeShiftRequestPill, describeShiftRequestWaitingOn } from "@dubgrid/domain";
import { PressableRow } from "../../../shared/components/PressableRow";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSpace,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";

/**
 * Your waiting request on the shift it is about, inside that shift's card
 * where its Drop shift and Swap were (owner, 2026-12-06, the "Request on the
 * shift card" canvas, B inset). It opens the request's page, where it is
 * answered or cancelled.
 */
export function ShiftRequestRow({
  request,
  onPress,
}: {
  request: Pick<MobileShiftRequest, "type" | "status" | "targetEmpId" | "targetName">;
  onPress: () => void;
}) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  const title = describeShiftRequestPill(request.type, "open").label;
  const waitingOn = describeShiftRequestWaitingOn(request);

  return (
    <View testID="shift-request-row">
      <PressableRow
        accessibilityLabel={`${title}. ${waitingOn}`}
        accessibilityRole="link"
        onPress={onPress}
        style={styles.row}
      >
        <Ionicons color={mobileColors.warningText} name="swap-horizontal" size={20} />
        <View style={styles.text}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.waitingOn}>{waitingOn}</Text>
        </View>
        <Ionicons color={mobileColors.warningText} name="chevron-forward" size={16} />
      </PressableRow>
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: mobileSpace.md,
      minHeight: 44,
      paddingHorizontal: mobileSpace.md,
      paddingVertical: mobileSpace.sm,
      borderRadius: mobileRadii.control,
      backgroundColor: mobileColors.warningSoft,
    },
    text: {
      flex: 1,
      minWidth: 0,
      gap: mobileSpace.xs,
    },
    title: {
      ...mobileTextWeighted("rowTitle", "semibold"),
      color: mobileColors.textPrimary,
    },
    waitingOn: {
      ...mobileTextWeighted("meta", "medium"),
      color: mobileColors.warningText,
    },
  });
