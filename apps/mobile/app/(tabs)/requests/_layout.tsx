import { Stack } from "expo-router";
import { screenSearchRouteOptions } from "../../../src/shared/components/ScreenSearch";
import { DeferredTab } from "../../../src/shared/navigation/DeferredTab";
import { useMobileColors } from "../../../src/shared/providers/ThemeModeProvider";
import { createTopLevelStackOptions } from "../../../src/shared/navigation/top-level-stack";

/** Each section's See all page, searched by name. */
const SEE_ALL_ROUTES = ["needs-you", "yours", "open-shifts", "team"] as const;

export default function RequestsLayout() {
  const mobileColors = useMobileColors();

  return (
    <DeferredTab>
      <Stack>
        <Stack.Screen name="index" options={createTopLevelStackOptions(mobileColors, "Requests")} />
        {SEE_ALL_ROUTES.map((name) => (
          <Stack.Screen
            key={name}
            name={name}
            options={screenSearchRouteOptions("Search people", mobileColors)}
          />
        ))}
      </Stack>
    </DeferredTab>
  );
}
