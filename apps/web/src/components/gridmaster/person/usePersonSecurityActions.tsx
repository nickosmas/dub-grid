"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/Button";
import ConfirmDialog from "@/components/ConfirmDialog";
import { requireCredentialAssurance } from "@/features/account/client";
import {
  runGridmasterPersonSecurityAction,
  type GridmasterPersonSecurityAction,
} from "@/features/gridmaster/client";
import type {
  GridmasterCalendarFeed,
  GridmasterKnownDevice,
  GridmasterPushDevice,
  GridmasterSession,
} from "@/features/gridmaster/person-record";
import { useStepUpAction } from "@/hooks/useStepUpAction";
import { formatClientErrorMessage } from "@/lib/client-facing";

interface Pending {
  input: GridmasterPersonSecurityAction;
  title: string;
  message?: string;
  /** Two or more consequences; a single one belongs in the message. */
  points?: string[];
  confirmLabel: string;
  success: string;
  destructive?: boolean;
}

/** The buttons and the one confirmation behind each Security and Sessions action. */
export function usePersonSecurityActions(userId: string | null, onChanged: () => void) {
  const stepUp = useStepUpAction();
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (!pending || !userId) return;
    setBusy(true);
    try {
      let lockStillHeld = false;
      const completed = await stepUp.run(async (accessToken) => {
        await requireCredentialAssurance(accessToken);
        const result = await runGridmasterPersonSecurityAction(userId, pending.input, accessToken);
        lockStillHeld = Boolean(result.loginLock?.locked);
      });
      if (!completed) return;
      toast.success(
        lockStillHeld
          ? "Sign-in lock cleared, but it still reads as locked. Try again in a minute."
          : pending.success,
      );
      setPending(null);
      onChanged();
    } catch (error) {
      toast.error(formatClientErrorMessage(error, "We couldn't do that. Try again."));
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  function button(label: string, next: Pending): ReactNode {
    return (
      <Button
        className={
          next.destructive ? "dg-btn dg-btn-danger dg-btn-sm" : "dg-btn dg-btn-secondary dg-btn-sm"
        }
        disabled={busy}
        onClick={() => setPending(next)}
      >
        {label}
      </Button>
    );
  }

  const securityConfirm = pending;
  const dialog = (
    <>
      {securityConfirm && !stepUp.dialog && (
        <ConfirmDialog
          title={securityConfirm.title}
          message={securityConfirm.message}
          summary={securityConfirm.points ? { points: securityConfirm.points } : undefined}
          confirmLabel={securityConfirm.confirmLabel}
          variant={securityConfirm.destructive ? "danger" : "warning"}
          isLoading={busy}
          onConfirm={confirm}
          onCancel={() => setPending(null)}
        />
      )}
      {stepUp.dialog}
    </>
  );

  if (!userId) {
    return { dialog: null } as const;
  }

  return {
    dialog,
    renderSessionActions: (session: GridmasterSession) =>
      button("End session", {
        input: { action: "endSession", sessionId: session.id },
        title: "End this session?",
        message: "The device has to sign in again, and their other sessions stay signed in.",
        confirmLabel: "End session",
        success: "Session ended",
        destructive: true,
      }),
    renderDeviceActions: (device: GridmasterKnownDevice) =>
      button("Forget", {
        input: { action: "forgetDevice", deviceId: device.id },
        title: "Forget this device?",
        points: [
          "Their next sign-in from it sends a new-device alert.",
          "Any session on it stays signed in.",
        ],
        confirmLabel: "Forget device",
        success: "Device forgotten",
        destructive: true,
      }),
    renderPushActions: (device: GridmasterPushDevice) =>
      button("Turn off", {
        input: { action: "disablePushDevice", deviceId: device.id },
        title: "Turn off push notifications to this device?",
        message:
          "If the app is still signed in, it turns them back on the next time it opens, so end its session for a lost phone.",
        confirmLabel: "Turn off",
        success: "Push notifications turned off for that device",
        destructive: true,
      }),
    renderFeedActions: (feed: GridmasterCalendarFeed) =>
      button("Revoke", {
        input: { action: "revokeCalendarFeed", feedId: feed.id },
        title: "Revoke this calendar feed?",
        message: "Its link stops working now, and they can create a new one from their profile.",
        confirmLabel: "Revoke",
        success: "Calendar feed revoked",
        destructive: true,
      }),
    loginLockActions: button("Clear lock", {
      input: { action: "clearLoginLock" },
      title: "Clear this sign-in lock?",
      message:
        "They can try to sign in again now. Another server may keep the lock for up to a minute.",
      confirmLabel: "Clear lock",
      success: "Sign-in lock cleared",
    }),
  } as const;
}
