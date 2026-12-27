import { Button } from "./Button";

/** The eye in a password field: shows what is typed, or hides it again. */
export function PasswordVisibilityButton({
  visible,
  onToggle,
  name = "password",
}: {
  visible: boolean;
  onToggle: () => void;
  /** What it shows, for a screen reader, on a page with several fields. */
  name?: string;
}) {
  return (
    <Button
      accessibilityLabel={`${visible ? "Hide" : "Show"} ${name}`}
      icon={visible ? "hidePassword" : "showPassword"}
      iconOnly
      onPress={onToggle}
      tone="ghost"
    />
  );
}
