import { Stack } from "expo-router";
import { SettingsGround } from "../../../src/shared/layout/SettingsGround";
import { DeferredTab } from "../../../src/shared/navigation/DeferredTab";
import { useMobileColors } from "../../../src/shared/providers/ThemeModeProvider";
import { mobileTypography } from "../../../src/shared/theme/tokens";
import { createDetailStackOptions } from "../../../src/shared/navigation/top-level-stack";

const PAGES = [
  // ProfileScreen replaces this with the person's name once it is known.
  { name: "index", title: "Profile" },
  { name: "account", title: "Profile details" },
  { name: "work", title: "Profile details" },
  { name: "security", title: "Security & sessions" },
  { name: "sessions", title: "Signed-in devices" },
  { name: "notifications", title: "Notifications" },
  { name: "privacy", title: "Privacy & data" },
  { name: "calendar", title: "Calendar subscription" },
  { name: "appearance", title: "Appearance" },
] as const;

export default function ProfileLayout() {
  return (
    <SettingsGround>
      <DeferredTab>
        <ProfileStack />
      </DeferredTab>
    </SettingsGround>
  );
}

/** Inside `SettingsGround`, so the bars take the pages' own colors. */
function ProfileStack() {
  const mobileColors = useMobileColors();

  return (
    <Stack>
      {PAGES.map(({ name, title }) => (
        <Stack.Screen
          key={name}
          name={name}
          options={{
            ...createDetailStackOptions(mobileColors, title, { scrollEdge: true }),
            // Each page draws its own name and shows it here once that has
            // scrolled away.
            headerTitleStyle: {
              color: "transparent",
              fontFamily: mobileTypography.fontFamily.bold,
            },
          }}
        />
      ))}
    </Stack>
  );
}
