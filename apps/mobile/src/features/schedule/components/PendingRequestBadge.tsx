import { StyleSheet, View } from "react-native";
import { Chip } from "../../../shared/components/Chip";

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
