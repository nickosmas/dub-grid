import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Chip } from "../../../shared/components/Chip";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileSpace, mobileText, type MobileColors } from "../../../shared/theme/tokens";

/**
 * Marks a shift that has a waiting request on it: a swap, an offered pickup,
 * a cover ask or a call-off. Just the badge; who must answer and what would
 * happen are on the Requests page (owner, 2026-12-06).
 */
export function PendingRequestBadge() {
  return (
    <View style={styles.root} testID="pending-request-badge">
      <Chip
        accessibilityLabel="Request pending on this shift"
        label="Request pending"
        tone="warning"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignSelf: "flex-start", flexShrink: 1 },
});

/**
 * The same mark as a line of text, for a list row that already carries its
 * job's pill: one pill per row (owner, 2026-12-06).
 */
export function PendingRequestNote() {
  const mobileColors = useMobileColors();
  const noteStyles = useMemo(() => createNoteStyles(mobileColors), [mobileColors]);
  return (
    <View
      accessibilityLabel="Request pending on this shift"
      style={noteStyles.row}
      testID="pending-request-badge"
    >
      <View style={noteStyles.dot} />
      <Text style={noteStyles.label}>Request pending</Text>
    </View>
  );
}

const createNoteStyles = (mobileColors: MobileColors) =>
  StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: mobileSpace.xs },
    dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: mobileColors.warningText },
    label: { ...mobileText.bodyStrong, color: mobileColors.warningText },
  });
