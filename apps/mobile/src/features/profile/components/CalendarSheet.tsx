import { useState } from "react";
import type { MobileCalendarSubscriptionIssued } from "@dubgrid/contracts";
import {
  CALENDAR_SUBSCRIBE_LABELS,
  buildCalendarSubscribeLinks,
  type CalendarSubscribeTarget,
} from "@dubgrid/domain";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Linking, StyleSheet, View } from "react-native";
import { AppText } from "../../../shared/components/AppText";
import { BottomSheetModal, SheetHeader } from "../../../shared/components/BottomSheetModal";
import { Button } from "../../../shared/components/Button";
import { ConfirmationModal } from "../../../shared/components/ConfirmationModal";
import { InlineError } from "../../../shared/components/InlineError";
import {
  createCalendarSubscription,
  getCalendarSubscription,
  revokeCalendarSubscription,
  rotateCalendarSubscription,
} from "../../../shared/lib/api";
import {
  getClientFriendlyErrorMessage,
  pushClientFriendlyErrorToast,
} from "../../../shared/lib/errors";
import { mobileQueryKeys } from "../../../shared/lib/mobile-query-keys";
import { useToast } from "../../../shared/providers/ToastProvider";
import { mobileSheetText, mobileSpace } from "../../../shared/theme/tokens";
import { useAccessToken } from "../../auth/hooks/useAccessToken";
import { CAN_OPEN_APPLE_CALENDAR, shareLink } from "../lib/device-copy";
import { ProfileList, ProfileNavRow } from "./ProfilePrimitives";
import type { ProviderLogoName } from "./ProviderLogo";

type CalendarAction = CalendarSubscribeTarget | "share";

type PendingConfirmation = { kind: "replace"; action: CalendarAction } | { kind: "disable" };

const ACTIONS: ReadonlyArray<{
  action: CalendarAction;
  label: string;
  iconName: ProviderLogoName | "share";
  iosOnly?: boolean;
}> = [
  {
    action: "apple",
    label: CALENDAR_SUBSCRIBE_LABELS.apple,
    iconName: "logo-apple",
    iosOnly: true,
  },
  { action: "google", label: CALENDAR_SUBSCRIBE_LABELS.google, iconName: "logo-google" },
  { action: "outlook", label: CALENDAR_SUBSCRIBE_LABELS.outlook, iconName: "logo-microsoft" },
  { action: "share", label: "Share link", iconName: "share" },
];

async function openCalendarAction(action: CalendarAction, feedUrl: string) {
  if (action === "share") {
    await shareLink(feedUrl);
    return;
  }
  await Linking.openURL(buildCalendarSubscribeLinks(feedUrl)[action]);
}

/**
 * Adds the private ICS feed to a calendar app in one tap.
 *
 * The schema holds one token per person and organization, and its raw URL
 * is disclosed only when issued. So a tap either creates the first link and
 * opens it, or, when a link already exists (created on web, say), confirms
 * that it replaces the old one before rotating. The issued URL is held while
 * Profile is open so a second row reuses it instead of rotating again.
 */
export function CalendarSheet({ visible, onDismiss }: { visible: boolean; onDismiss: () => void }) {
  const accessToken = useAccessToken();
  const { pushToast } = useToast();
  const [issued, setIssued] = useState<MobileCalendarSubscriptionIssued | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);

  const statusQuery = useQuery({
    queryKey: mobileQueryKeys.calendarSubscription(accessToken),
    queryFn: ({ signal }) => getCalendarSubscription(accessToken!, signal),
    enabled: Boolean(accessToken),
  });

  const issueMutation = useMutation({
    mutationFn: async ({ action, mode }: { action: CalendarAction; mode: "create" | "rotate" }) => {
      const result =
        mode === "create"
          ? await createCalendarSubscription(accessToken!)
          : await rotateCalendarSubscription(accessToken!);
      return { action, result };
    },
    onSuccess: async ({ action, result }) => {
      setIssued(result);
      await statusQuery.refetch();
      await openIssuedLink(action, result.feedUrl);
    },
    onError: (error) => {
      pushClientFriendlyErrorToast(pushToast, {
        error,
        title: "Couldn't add calendar",
        fallbackMessage: "Try again.",
      });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: () => revokeCalendarSubscription(accessToken!),
    onSuccess: async () => {
      setIssued(null);
      await statusQuery.refetch();
      pushToast({
        tone: "success",
        title: "Calendar sync is off",
        message: "Calendar apps stop receiving updates.",
      });
    },
    onError: (error) => {
      pushClientFriendlyErrorToast(pushToast, {
        error,
        title: "Couldn't turn off calendar sync",
        fallbackMessage: "Try again.",
      });
    },
  });

  // The link already exists by now, so a failed open must not read as a
  // failed create.
  async function openIssuedLink(action: CalendarAction, feedUrl: string) {
    try {
      await openCalendarAction(action, feedUrl);
    } catch {
      pushToast(
        action === "share"
          ? { tone: "error", title: "Couldn't share the link", message: "Try again." }
          : {
              tone: "error",
              title: "Couldn't open the calendar",
              message: "Use Share link and open it in your calendar app.",
            },
      );
    }
  }

  const isActive = statusQuery.data?.active ?? false;
  const isBusy = issueMutation.isPending || revokeMutation.isPending;

  function handleAction(action: CalendarAction) {
    if (isBusy) return;
    if (issued) {
      void openIssuedLink(action, issued.feedUrl);
      return;
    }
    if (isActive) {
      setPendingConfirmation({ kind: "replace", action });
      return;
    }
    issueMutation.mutate({ action, mode: "create" });
  }

  async function confirmPendingAction() {
    const pending = pendingConfirmation;
    if (!pending) return;
    setPendingConfirmation(null);
    if (pending.kind === "replace") {
      issueMutation.mutate({ action: pending.action, mode: "rotate" });
    } else {
      revokeMutation.mutate();
    }
  }

  const visibleActions = ACTIONS.filter((entry) => !entry.iosOnly || CAN_OPEN_APPLE_CALENDAR);

  const loadFailed = !statusQuery.data && Boolean(statusQuery.error);
  let footer = null;
  if (loadFailed) {
    footer = (
      <Button
        label="Try again"
        loading={statusQuery.isFetching}
        onPress={() => statusQuery.refetch()}
      />
    );
  } else if (isActive) {
    footer = (
      <Button
        disabled={isBusy}
        label="Turn off calendar sync"
        loading={revokeMutation.isPending}
        onPress={() => setPendingConfirmation({ kind: "disable" })}
        tone="danger"
      />
    );
  }

  return (
    <>
      <BottomSheetModal
        debugName="Calendar subscription"
        footer={footer}
        header={<SheetHeader title="Calendar subscription" />}
        onDismiss={onDismiss}
        visible={visible}
      >
        <View style={styles.body}>
          {loadFailed ? (
            <InlineError
              message={getClientFriendlyErrorMessage(
                statusQuery.error,
                "Couldn't load calendar subscription.",
              )}
            />
          ) : (
            <>
              <AppText style={mobileSheetText} tone="secondary" variant="body">
                Updates automatically. The link is private to you.
              </AppText>
              <ProfileList>
                {visibleActions.map((entry, index) => (
                  <ProfileNavRow
                    key={entry.action}
                    // A tap before the status is known could replace a link unasked.
                    disabled={isBusy || !statusQuery.data}
                    iconName={entry.iconName}
                    isLast={index === visibleActions.length - 1}
                    label={entry.label}
                    loading={
                      issueMutation.isPending && issueMutation.variables?.action === entry.action
                    }
                    onPress={() => handleAction(entry.action)}
                    opensPage={false}
                  />
                ))}
              </ProfileList>
            </>
          )}
        </View>
      </BottomSheetModal>
      <ConfirmationModal
        body={
          pendingConfirmation?.kind === "disable"
            ? "Calendar apps stop receiving updates until you add a calendar again."
            : "Any calendar already using the old link stops updating."
        }
        iconName={pendingConfirmation?.kind === "disable" ? "turnOff" : "reset"}
        confirmLabel={pendingConfirmation?.kind === "disable" ? "Turn off" : "Replace"}
        confirmTone={pendingConfirmation?.kind === "disable" ? "danger" : "primary"}
        loading={isBusy}
        onCancel={() => setPendingConfirmation(null)}
        onConfirm={confirmPendingAction}
        title={
          pendingConfirmation?.kind === "disable"
            ? "Turn off calendar sync?"
            : "Replace the existing link?"
        }
        visible={pendingConfirmation != null}
      />
    </>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: mobileSpace.md,
  },
});
