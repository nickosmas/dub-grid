// iOS draws the menu button itself, in glass; measured from the app on an iPhone Duo.
import { SymbolView } from "expo-symbols";
import { Text, View } from "react-native";

import { useGlassTint } from "../../../apps/mobile/src/shared/layout/GlassSky";
import { useIsDarkMode } from "../../../apps/mobile/src/shared/providers/ThemeModeProvider";

export function DropdownPicker({ options, value, onTint = false, labelMinWidth }) {
  const tint = useGlassTint();
  const isLight = useIsDarkMode() || onTint;
  const ink = isLight ? "#FFFFFF" : "#000000";
  const clear = isLight ? "rgba(255,255,255,0.16)" : "rgba(118,118,128,0.12)";
  return (
    <View
      style={{
        alignSelf: "center",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        height: 48,
        minWidth: (labelMinWidth ?? 0) + 24,
        paddingHorizontal: 12,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: isLight ? "rgba(255,255,255,0.24)" : "rgba(0,0,0,0.08)",
        backgroundColor: (onTint && tint) || clear,
      }}
    >
      <Text style={{ fontFamily: "system-ui", fontSize: 16, fontWeight: "500", color: ink }}>
        {options.find((option) => option.value === value)?.label}
      </Text>
      <SymbolView name="chevron.up.chevron.down" size={18} tintColor={ink} />
    </View>
  );
}
