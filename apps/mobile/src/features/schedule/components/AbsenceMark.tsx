import { StyleSheet, View } from "react-native";
import { Text } from "../../../shared/components/Text";
import { useMobileColors } from "../../../shared/providers/ThemeModeProvider";
import { mobileSpace, mobileText } from "../../../shared/theme/tokens";
import { CallOffStripes } from "./CallOffBar";

/**
 * An absence beside a shift, as the call-off bar draws it: a small striped
 * square and the absence's name in red, so it never reads as a job pill.
 */
export function AbsenceMark({ label, inverse = false }: { label: string; inverse?: boolean }) {
  const colors = useMobileColors();
  return (
    <View accessibilityLabel={`Absence ${label}`} accessible style={styles.root}>
      <View style={styles.swatch}>
        <CallOffStripes color={colors.danger} tint={colors.dangerBorder} />
      </View>
      <Text
        fit="compact"
        numberOfLines={1}
        style={[styles.label, { color: inverse ? colors.textInverse : colors.dangerText }]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { ...mobileText.label, flexShrink: 1 },
  root: { alignItems: "center", flexDirection: "row", flexShrink: 1, gap: mobileSpace.xs },
  swatch: { borderRadius: 3, height: 12, overflow: "hidden", width: 12 },
});
