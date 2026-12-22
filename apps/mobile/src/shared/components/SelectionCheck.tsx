import { useMobileColors } from "../providers/ThemeModeProvider";
import { AppIcon } from "./AppIcon";

/**
 * The chosen row's mark in every list that asks the user to choose one: a
 * bare checkmark in the brand colour, on the chosen row only.
 */
export function SelectionCheck({ selected = true }: { selected?: boolean }) {
  const mobileColors = useMobileColors();
  if (!selected) return null;
  return <AppIcon color={mobileColors.brand} name="check" size={22} />;
}
