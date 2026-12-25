"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { BrandLoadingScreen } from "@/components/BrandLoadingScreen";
import { formatClientErrorMessage } from "@/lib/client-facing";
import * as Sentry from "@/lib/sentry";
import { Banner } from "@/components/ui/Banner";
import { SandboxPicture } from "@/features/guides/GuidePictures";
import { keepMissingLessons } from "@/features/guides/guide-store";
import { recordGuideFinished } from "@/features/onboarding/client/api";
import { reopenPage } from "@/features/test-sandbox/client";
import type { LessonId } from "@/features/guides/guides";
import { SANDBOX_OPEN_ELSEWHERE_CODE } from "@/lib/sandbox-cookie";

interface CreateSandboxDialogProps {
  /** Starts once the sandbox opens. */
  lesson?: LessonId;
  /** Goes straight in, for someone who has read what the sandbox is. */
  enterNow?: boolean;
  /** Where opening it is remembered, so the next lesson skips the introduction. */
  orgId?: string | null;
  onClose: () => void;
}

/** "2:14 PM" today, "Nov 11, 2:14 PM" otherwise; null when the time is unknown. */
function formatStartedAt(startedAt: unknown): string | null {
  if (typeof startedAt !== "string") return null;
  const date = new Date(startedAt);
  if (Number.isNaN(date.getTime())) return null;
  const sameDay = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(
    undefined,
    sameDay
      ? { hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" },
  );
}

export default function CreateSandboxDialog({
  lesson,
  enterNow = false,
  orgId = null,
  onClose,
}: CreateSandboxDialogProps) {
  const [isLoading, setIsLoading] = useState(enterNow);
  const [error, setError] = useState<string | null>(null);
  // Set when the server found a sandbox open in another session. Nothing has
  // been deleted yet; the person decides whether to replace it.
  const [openElsewhere, setOpenElsewhere] = useState<{ startedAt: string | null } | null>(null);

  async function enter(replaceExisting: boolean) {
    setIsLoading(true);
    setError(null);
    // Awaited because the page is about to be left; a failure only means the
    // introduction shows again.
    if (orgId && !enterNow) {
      await recordGuideFinished(orgId, "sandbox").catch(Sentry.captureException);
    }
    try {
      const response = await fetch("/api/test-sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          replaceExisting ? { action: "enter", replaceExisting } : { action: "enter" },
        ),
      });
      const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (response.status === 409 && body?.code === SANDBOX_OPEN_ELSEWHERE_CODE) {
        setOpenElsewhere({ startedAt: formatStartedAt(body.startedAt) });
        setIsLoading(false);
        return;
      }
      if (!response.ok) {
        setError(
          formatClientErrorMessage(body?.error, "We couldn't open Practice Mode. Try again."),
        );
        setIsLoading(false);
        return;
      }
      keepMissingLessons(body?.missingLessons);
      reopenPage(lesson);
    } catch {
      setError("We couldn't reach the server. Try again in a moment.");
      setIsLoading(false);
    }
  }

  const hasEntered = useRef(false);
  const enterOnce = useEffectEvent(() => {
    if (!enterNow || hasEntered.current) return;
    hasEntered.current = true;
    void enter(false);
  });
  useEffect(() => enterOnce(), []);

  const errorBanner = error ? (
    <Banner tone="danger" role="alert" className="mt-2">
      {error}
    </Banner>
  ) : null;

  // Cloning the organization takes a while and ends in a reload, so the
  // dialog gives way to a full-screen Climb until then; an error brings it back.
  if (isLoading) {
    return (
      <BrandLoadingScreen animation="climb" revealAfterMs={0} label="Starting Practice Mode" />
    );
  }

  if (openElsewhere) {
    return (
      <ConfirmDialog
        title="Start Practice Mode here instead?"
        message={
          <div>
            <p style={{ margin: "0 0 12px 0" }}>
              You already have Practice Mode open in another window or device
              {openElsewhere.startedAt ? `, started ${openElsewhere.startedAt}` : ""}. You can only
              have it open in one place.
            </p>
            <p style={{ margin: "0 0 12px 0" }}>
              Starting it here closes it there and discards those changes. Your real schedule
              isn&rsquo;t affected either way.
            </p>
            {errorBanner}
          </div>
        }
        confirmLabel="Start here instead"
        cancelLabel="Cancel"
        variant="danger"
        isLoading={isLoading}
        onConfirm={() => enter(true)}
        onCancel={onClose}
      />
    );
  }

  return (
    <ConfirmDialog
      picture={<SandboxPicture />}
      title="Try it in Practice Mode"
      message={
        <div>
          <p style={{ margin: 0 }}>Nothing you do there affects your real schedule.</p>
          {errorBanner}
        </div>
      }
      confirmLabel="Start practicing"
      cancelLabel="Cancel"
      variant="info"
      isLoading={isLoading}
      onConfirm={() => enter(false)}
      onCancel={onClose}
    />
  );
}
