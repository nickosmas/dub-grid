import { useEffect, useState, type PropsWithChildren } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Keyboard } from "react-native";
import { Button } from "../../../shared/components/Button";
import {
  BottomSheetModal,
  SheetActions,
  SheetCopy,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { useModalHandoff } from "../../../shared/hooks/useModalHandoff";
import { handleExpiredMobileSession } from "../../../shared/lib/auth-reset";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { TwoFactorSheet } from "../../profile/components/TwoFactorSheet";
import { useBootstrap } from "../hooks/useBootstrap";

/**
 * After DubGrid support resets someone's two-factor, holds the app until they
 * enroll again, like the web gate. It stands aside while the two-factor sheet
 * is open and asks bootstrap again when it closes. The flag comes from bootstrap,
 * which defaults to not required, so a stale server never holds anyone here.
 */
export function TwoFactorReenrollGate({ children }: PropsWithChildren) {
  const { accessToken } = useSessionState();
  const bootstrapQuery = useBootstrap(accessToken);
  const queryClient = useQueryClient();
  const required = bootstrapQuery.data?.mfaReenrollRequired === true;
  // Terms come first: two gate sheets at once is a pair iOS refuses.
  const termsPending = bootstrapQuery.data?.acceptedCurrentTerms === false;
  // Two sheets at once is a pair iOS refuses, so the setup sheet waits for
  // this one to leave.
  const [stage, setStage] = useState<"gate" | "leaving" | "setup" | "rechecking">("gate");
  const handoff = useModalHandoff();

  function openSetup() {
    setStage("leaving");
    handoff(() => setStage("setup"));
  }

  // Held while bootstrap re-checks, so the gate does not flash back up over a
  // finished enrollment.
  function closeSetup() {
    setStage("rechecking");
    void queryClient
      .invalidateQueries({ queryKey: ["mobile", "bootstrap"] })
      .catch(() => undefined)
      .finally(() => handoff(() => setStage("gate")));
  }

  const visible = required && !termsPending && stage === "gate";

  useEffect(() => {
    if (visible) Keyboard.dismiss();
  }, [visible]);

  return (
    <>
      {children}
      <BottomSheetModal
        presentationKind="gate"
        accessibilityRole="alert"
        dismissDisabled
        footer={
          <SheetActions
            primaryAction={<Button label="Set up two-factor" onPress={openSetup} tone="primary" />}
          >
            <Button label="Sign out" onPress={() => handleExpiredMobileSession()} tone="neutral" />
          </SheetActions>
        }
        header={<SheetHeader title="Your two-factor was reset" />}
        onDismiss={() => {}}
        visible={visible}
      >
        <SheetCopy body="Set it up again to keep using the app." />
      </BottomSheetModal>
      {required ? <TwoFactorSheet onDismiss={closeSetup} visible={stage === "setup"} /> : null}
    </>
  );
}
