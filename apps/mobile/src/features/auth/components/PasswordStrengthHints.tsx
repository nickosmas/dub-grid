import { StyleSheet, View } from "react-native";
import { AppText } from "../../../shared/components/AppText";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileSpace, mobileTextWeighted } from "../../../shared/theme/tokens";
import {
  PASSWORD_STRENGTH_LABELS,
  getPasswordStrengthHints,
  getPasswordStrengthLevel,
} from "@dubgrid/domain";
import { AuthNote } from "./AuthShell";
import { AppIcon } from "../../../shared/components/AppIcon";

/**
 * The password rules as plain text under the field, the way iOS lists a
 * password's requirements, on the fields' own fill: each rule led by a check
 * that fills in once it is met.
 */
export function PasswordStrengthHints({ password }: { password: string }) {
  const mobileColors = useMobileColors();
  const hints = getPasswordStrengthHints(password);
  const level = getPasswordStrengthLevel(password);
  const hasStartedTyping = password.length > 0;

  const levelTone = level === 2 ? "success" : level === 0 ? "danger" : "warning";

  return (
    <AuthNote>
      <View accessibilityLabel="Password strength hints" style={styles.root}>
        <View style={styles.header}>
          <AppText style={styles.headerText} tone="muted" variant="meta">
            Password strength
          </AppText>
          {hasStartedTyping ? (
            <AppText style={styles.headerText} tone={levelTone} variant="meta">
              {PASSWORD_STRENGTH_LABELS[level]}
            </AppText>
          ) : null}
        </View>
        <View style={styles.hintList}>
          {hints.map((hint) => (
            <View key={hint.id} style={styles.hintRow}>
              <AppIcon
                color={hint.met ? mobileColors.success : mobileColors.textSubtle}
                filled={hint.met}
                name={hint.met ? "success" : "unmet"}
                size={16}
              />
              <AppText
                style={styles.hintText}
                tone={hint.met ? "secondary" : "subtle"}
                variant="meta"
              >
                {hint.label}
              </AppText>
            </View>
          ))}
        </View>
      </View>
    </AuthNote>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: mobileSpace.sm,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: mobileSpace.sm,
  },
  headerText: mobileTextWeighted("meta", "semibold"),
  hintList: {
    gap: mobileSpace.xs,
  },
  hintRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: mobileSpace.sm,
  },
  // A long hint wraps beside its check instead of sizing to the full row.
  hintText: {
    flexShrink: 1,
  },
});
