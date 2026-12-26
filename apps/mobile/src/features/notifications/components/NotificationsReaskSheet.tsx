import { useEffect, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import {
  BottomSheetModal,
  SheetCopy,
  SheetHeader,
} from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { useLastValue } from "../../../shared/hooks/useLastValue";
import { getUserIdFromAccessToken } from "../../../shared/lib/access-token";
import { loadNotificationsAsk, saveNotificationsAsk } from "../../../shared/lib/session";
import { useSessionState } from "../../../shared/providers/AuthSessionProvider";
import { mobileSpace } from "../../../shared/theme/tokens";
import { useBootstrap } from "../../auth/hooks/useBootstrap";
import { useTurnOnNotifications } from "../hooks/useTurnOnNotifications";
import { shouldReaskForNotifications } from "../lib/notifications-ask";
import { getPromptPermissionState } from "../lib/push-permission";
import {
  describeWaitingRequest,
  subscribeShiftRequestSent,
  type SentShiftRequest,
} from "../lib/request-sent-signal";

/**
 * Long enough for the sheet or confirmation the request was sent from to
 * finish closing, since iOS can't present one sheet while another leaves.
 */
const AFTER_SEND_DELAY_MS = 700;

type Reask = { request: SentShiftRequest; canPrompt: boolean };

/**
 * The one re-ask, once ever: someone who chose Not now at the notifications
 * step sends their first request, and is offered the one thing that tells
 * them when it's answered. While the phone can still ask, the button shows
 * its prompt; once the phone has said no, it opens Settings instead.
 */
export function NotificationsReaskSheet() {
  const { accessToken } = useSessionState();
  const orgId = useBootstrap(accessToken).data?.currentOrg.id ?? null;
  const userId = getUserIdFromAccessToken(accessToken);
  const [reask, setReask] = useState<Reask | null>(null);

  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let busy = false;
    const unsubscribe = subscribeShiftRequestSent((request) => {
      if (busy) return;
      busy = true;
      void Promise.all([getPromptPermissionState(), loadNotificationsAsk()])
        .then(async ([permission, records]) => {
          const record = records[userId];
          if (!record || !shouldReaskForNotifications(permission, record)) return;
          await saveNotificationsAsk(userId, { ...record, reasked: true });
          timer = setTimeout(
            () => setReask({ request, canPrompt: permission === "undetermined" }),
            AFTER_SEND_DELAY_MS,
          );
        })
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [userId]);

  const close = () => setReask(null);
  const shown = useLastValue(reask);

  return (
    <BottomSheetModal
      debugName="Notifications re-ask"
      footer={
        shown ? <ReaskActions canPrompt={shown.canPrompt} onDone={close} orgId={orgId} /> : null
      }
      header={<SheetHeader title="Get told when it's answered" />}
      onDismiss={close}
      visible={reask !== null}
    >
      {shown ? <SheetCopy body={describeWaitingRequest(shown.request)} /> : null}
    </BottomSheetModal>
  );
}

function ReaskActions({
  canPrompt,
  orgId,
  onDone,
}: {
  canPrompt: boolean;
  orgId: string | null;
  onDone: () => void;
}) {
  const turnOn = useTurnOnNotifications(orgId);
  const [busy, setBusy] = useState(false);

  const handlePrimary = async () => {
    if (!canPrompt) {
      onDone();
      void Linking.openSettings();
      return;
    }
    setBusy(true);
    await turnOn();
    onDone();
  };

  return (
    <View style={styles.actions}>
      <Button
        label={canPrompt ? "Turn on notifications" : "Open Settings"}
        loading={busy}
        onPress={() => handlePrimary()}
      />
      <Button disabled={busy} label="Not now" onPress={onDone} tone="link" />
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: mobileSpace.xs,
  },
});
