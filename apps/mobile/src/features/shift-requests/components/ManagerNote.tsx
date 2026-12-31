import type { MobileShiftRequest } from "@dubgrid/contracts";
import { managerNoteOf } from "@dubgrid/domain";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import {
  mobileRadii,
  mobileSheetNote,
  mobileSpace,
  mobileText,
  mobileTextWeighted,
  type MobileColors,
} from "../../../shared/theme/tokens";

/** What the manager wrote on a request, the same block wherever it opens. */
export function ManagerNote({ request }: { request: MobileShiftRequest }) {
  const note = managerNoteOf(request.adminNote);
  if (!note) return null;
  return (
    <RequestNote
      heading={request.adminName ? `Note from ${request.adminName}` : "Manager note"}
      text={note}
    />
  );
}

/** Someone's own words on a request, under whose they are. */
export function RequestNote({ heading, text }: { heading: string; text: string }) {
  const mobileColors = useMobileColors();
  const styles = useMemo(() => createStyles(mobileColors), [mobileColors]);
  return (
    <View style={styles.note}>
      <Text style={styles.heading}>{heading}</Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const createStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    note: {
      ...mobileSheetNote(mobileColors),
      gap: mobileSpace.xs,
      padding: mobileSpace.md,
      borderRadius: mobileRadii.control,
      borderCurve: "continuous",
    },
    heading: {
      ...mobileTextWeighted("meta", "semibold"),
      color: mobileColors.textSecondary,
    },
    text: {
      ...mobileText.body,
      color: mobileColors.textPrimary,
    },
  });
