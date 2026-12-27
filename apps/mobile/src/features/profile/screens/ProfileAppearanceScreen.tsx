import { useReturnToSplit } from "../../../shared/layout/useReturnToSplit";
import { useThemeMode } from "../../../shared/providers/ThemeModeProvider";
import { ProfileChoiceGroup, ProfileIcon } from "../components/ProfilePrimitives";
import { SettingsPage } from "../components/SettingsPage";
import { APPEARANCE_OPTIONS } from "../lib/appearance-options";

export default function ProfileAppearanceScreen({ embedded = false }: { embedded?: boolean } = {}) {
  useReturnToSplit(!embedded, "appearance");
  const { preference, setPreference } = useThemeMode();

  return (
    <SettingsPage
      art="appearance"
      caption="Select a light or dark theme, or match your phone's setting."
      embedded={embedded}
      title="Appearance"
    >
      <ProfileChoiceGroup
        items={APPEARANCE_OPTIONS.map((option) => ({
          id: option.id,
          name: option.label,
          leading: <ProfileIcon name={option.icon} />,
        }))}
        onToggle={setPreference}
        selectedIds={[preference]}
        selection="single"
      />
    </SettingsPage>
  );
}
