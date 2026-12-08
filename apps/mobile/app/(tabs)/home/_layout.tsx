import { Stack } from "expo-router";
import {
  createCommonStackOptions,
  createDetailStackOptions,
} from "../../../src/shared/navigation/top-level-stack";
import { useMobileColors } from "../../../src/shared/providers/ThemeModeProvider";

// Each of Home's drill-ins is a place of its own: iOS's large title, which
// settles into the bar as the page scrolls, as People and Settings do
// (owner, 2026-12-01).
const LARGE = { largeTitle: true } as const;

export default function HomeLayout() {
  const mobileColors = useMobileColors();

  return (
    <Stack screenOptions={createCommonStackOptions(mobileColors)}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen
        name="coverage"
        options={createDetailStackOptions(mobileColors, "Coverage", LARGE)}
      />
      <Stack.Screen
        name="open-shifts"
        options={createDetailStackOptions(mobileColors, "Open shifts", LARGE)}
      />
      <Stack.Screen
        name="staff-hours"
        options={createDetailStackOptions(mobileColors, "Overtime watch", LARGE)}
      />
      <Stack.Screen
        name="activity"
        options={createDetailStackOptions(mobileColors, "Recent activity", LARGE)}
      />
      <Stack.Screen name="day" options={createDetailStackOptions(mobileColors, "")} />
      <Stack.Screen
        name="pending-approvals"
        options={createDetailStackOptions(mobileColors, "Pending approvals", LARGE)}
      />
    </Stack>
  );
}
