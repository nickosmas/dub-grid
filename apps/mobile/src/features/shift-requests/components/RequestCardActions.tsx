import { ActionButtons } from "../../../shared/components/ActionButtons";
import { Button } from "../../../shared/components/Button";

export type RequestCardAction = {
  key: string;
  label: string;
  /** The way forward is filled blue; Decline, Back out and Cancel request stay gray, never red. */
  emphasis: "primary" | "plain";
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
};

/**
 * A request card's actions as buttons under its ticket: peers side by side
 * at equal width, the way forward filled and the other gray.
 */
export function RequestCardActions({ actions }: { actions: ReadonlyArray<RequestCardAction> }) {
  if (actions.length === 0) return null;

  return (
    <ActionButtons>
      {actions.map((action) => (
        <Button
          accessibilityLabel={action.label}
          disabled={action.disabled}
          key={action.key}
          label={action.label}
          loading={action.loading}
          tone={action.emphasis === "primary" ? "primary" : "neutral"}
          onPress={action.onPress}
        />
      ))}
    </ActionButtons>
  );
}
