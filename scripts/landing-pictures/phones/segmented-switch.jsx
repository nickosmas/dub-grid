// iOS draws the segmented control itself; measured from the app on an iPhone.
import { View } from "react-native";

import { Text } from "../../../apps/mobile/src/shared/components/Text";
import { useIsDarkMode } from "../../../apps/mobile/src/shared/providers/ThemeModeProvider";

export function SegmentedSwitch({ options, value }) {
  const isDark = useIsDarkMode();
  const track = isDark ? "rgba(118,118,128,0.24)" : "#EDEDED";
  const thumb = isDark ? "#636366" : "#FFFFFF";
  return (
    <View
      style={{
        flexDirection: "row",
        alignSelf: "stretch",
        height: 32,
        padding: 2,
        borderRadius: 16,
        backgroundColor: track,
      }}
    >
      {options.map((option) => (
        <View
          key={option.value}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 14,
            backgroundColor: option.value === value ? thumb : "transparent",
          }}
        >
          <Text
            style={{
              fontFamily: "Inter_500Medium",
              fontSize: 13,
              lineHeight: 18,
              color: isDark ? "#FFFFFF" : "#000000",
            }}
          >
            {option.label}
          </Text>
        </View>
      ))}
    </View>
  );
}
