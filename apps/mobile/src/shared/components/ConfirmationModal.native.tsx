import { useEffect, useRef } from "react";
import { Alert, type AlertButton } from "react-native";
import { isAppLockEngaged } from "../lib/app-lock";
import { hapticImpact } from "../lib/haptics";
import { confirmationAlertSpec } from "./confirmation-alert";
import type { ConfirmationModalProps } from "./ConfirmationModal";

export type { ConfirmationModalProps } from "./ConfirmationModal";

/**
 * A confirmation is always the phone's own alert, never a sheet (owner,
 * 2026-12-26): UIKit's on iOS, Material's AlertDialog on Android. The web
 * build and the tests keep the drawn card in `ConfirmationModal.tsx`.
 */
export function ConfirmationModal(props: ConfirmationModalProps) {
  const { visible, error } = props;
  // Read at press time: the alert's buttons outlive the render that made them.
  const latest = useRef(props);
  latest.current = props;
  const shownRef = useRef(false);
  const confirm = () => {
    const current = latest.current;
    // The system draws its alert above the app lock, so it can only be backed
    // out of there.
    if (isAppLockEngaged()) {
      current.onCancel();
      return;
    }
    if (current.confirmTone === "danger") hapticImpact("medium");
    void Promise.resolve()
      .then(() => current.onConfirm())
      // A failure is the caller's to report, through `error` or a toast.
      .catch(() => undefined);
  };

  useEffect(() => {
    if (!visible) {
      shownRef.current = false;
      return;
    }
    if (shownRef.current) return;
    shownRef.current = true;
    const current = latest.current;
    const spec = confirmationAlertSpec(current);
    const buttons: AlertButton[] = spec.buttons.map((button) => ({
      text: button.text,
      style: button.style,
      onPress:
        button.kind === "cancel"
          ? current.onCancel
          : button.kind === "secondary"
            ? () =>
                isAppLockEngaged() ? current.onCancel() : void current.secondaryAction?.onPress()
            : confirm,
    }));
    Alert.alert(spec.title, spec.message, buttons, {
      cancelable: true,
      onDismiss: () => latest.current.onCancel(),
    });
  }, [visible]);

  // The alert closed when it was answered; a failure comes back as `error`
  // while the caller still holds it open, so it gets an alert of its own.
  useEffect(() => {
    if (!visible || !error) return;
    const current = latest.current;
    Alert.alert(current.title, error, [
      { text: current.cancelLabel ?? "Cancel", style: "cancel", onPress: current.onCancel },
      { text: "Try again", onPress: confirm },
    ]);
  }, [visible, error]);

  return null;
}
