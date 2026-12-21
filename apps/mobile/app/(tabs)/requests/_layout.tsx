import { Stack } from "expo-router";
import { screenSearchRouteOptions } from "../../../src/shared/components/ScreenSearch";
import { useSplitLayout } from "../../../src/shared/layout/SplitView";
import { DeferredTab } from "../../../src/shared/navigation/DeferredTab";
import { useMobileColors } from "../../../src/shared/providers/ThemeModeProvider";
import { createTopLevelStackOptions } from "../../../src/shared/navigation/top-level-stack";

/** Each section's See all page and Past requests, searched by name. */
const SEARCHED_ROUTES = ["needs-you", "yours", "open-shifts", "team", "history"] as const;

export default function RequestsLayout() {
  const mobileColors = useMobileColors();
  // Split, the list pane carries its own search field instead.
  const split = useSplitLayout() !== null;
  const searchedOptions = split ? {} : screenSearchRouteOptions("Search people", mobileColors);

  return (
    <DeferredTab>
      <Stack>
        <Stack.Screen name="index" options={createTopLevelStackOptions(mobileColors, "Requests")} />
        {SEARCHED_ROUTES.map((name) => (
          <Stack.Screen key={name} name={name} options={searchedOptions} />
        ))}
      </Stack>
    </DeferredTab>
  );
}
