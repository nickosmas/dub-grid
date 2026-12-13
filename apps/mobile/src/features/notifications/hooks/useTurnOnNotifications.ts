import { useCallback } from "react";
import { savePushOptedOut, type NotificationsAskRecord } from "../../../shared/lib/session";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { useToast } from "../../../shared/providers/ToastProvider";
import { toAskAnswer } from "../lib/notifications-ask";
import { requestPromptPermission } from "../lib/push-permission";
import { usePushRegistration } from "./usePushRegistration";

/**
 * Shows the OS prompt and acts on the answer: on Allow the device registers
 * at once and a quiet toast says so; on Don't Allow nothing more is said.
 * Resolves with the answer to keep.
 */
export function useTurnOnNotifications(orgId: string | null) {
  const { accessToken } = useSessionState();
  const { pushToast } = useToast();
  const push = usePushRegistration(accessToken, orgId, { autoRegister: false });

  return useCallback(async (): Promise<NotificationsAskRecord["answer"]> => {
    const permission = await requestPromptPermission().catch(() => "undetermined" as const);
    if (permission === "granted") {
      // Turning them on here overrides an earlier switch-off in Profile.
      await savePushOptedOut(false).catch(() => undefined);
      void push.refreshPushRegistration();
      pushToast({ tone: "success", message: "Notifications are on" });
    }
    return toAskAnswer(permission);
  }, [push, pushToast]);
}
