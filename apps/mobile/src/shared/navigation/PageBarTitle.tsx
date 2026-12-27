import { Stack } from "expo-router";
import { useMobileColors } from "../providers/ThemeModeProvider";
import { mobileTypography } from "../theme/tokens";

/** Names the bar for a page that draws its own title, seen only once that has scrolled away. */
export function PageBarTitle({ title, visible }: { title: string; visible: boolean }) {
  const mobileColors = useMobileColors();
  return (
    <Stack.Screen
      options={{
        title,
        headerTitleStyle: {
          color: visible ? mobileColors.textPrimary : "transparent",
          fontFamily: mobileTypography.fontFamily.bold,
        },
      }}
    />
  );
}
