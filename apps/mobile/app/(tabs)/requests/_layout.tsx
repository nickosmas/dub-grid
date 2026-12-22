import { Stack } from "expo-router";
import { REQUEST_SEARCH_PLACEHOLDER } from "../../../src/features/shift-requests/lib/request-search-placeholder";
import { screenSearchRouteOptions } from "../../../src/shared/components/ScreenSearch";
import { useSplitLayout } from "../../../src/shared/layout/SplitView";
import { DeferredTab } from "../../../src/shared/navigation/DeferredTab";
import { useMobileColors } from "../../../src/shared/providers/ThemeModeProvider";
import { createTopLevelStackOptions } from "../../../src/shared/navigation/top-level-stack";

/** Each section's See all page and Past requests, each searched on its own. */
const SEARCHED_ROUTES = ["needs-you", "yours", "open-shifts", "team", "history"] as const;

export default function RequestsLayout() {
  const mobileColors = useMobileColors();
  // Split, the list pane carries its own search field instead.
  const split = useSplitLayout() !== null;
  const searchedOptions = split
    ? {}
    : screenSearchRouteOptions(REQUEST_SEARCH_PLACEHOLDER, mobileColors);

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
