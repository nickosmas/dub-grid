"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/Button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { fetchOnboardingStatus, recordGuideFinished } from "@/features/onboarding/client/api";
import * as Sentry from "@/lib/sentry";
import { useGuideState } from "./guide-store";

const NEW_FOR_DAYS = 30;
const DAY_MS = 86_400_000;

const publishButton = () => document.querySelector('[data-tour="draft-banner-publish"]');

/** Says once, beside Publish, what a draft is, to someone in their first month. */
export function FirstDraftHint({ orgId }: { orgId: string }) {
  const { guide } = useGuideState();
  const [isDismissed, setIsDismissed] = useState(false);
  const { data: isNew } = useQuery({
    queryKey: ["first-draft-hint", orgId],
    queryFn: () => fetchOnboardingStatus(orgId),
    staleTime: Infinity,
    select: ({ completedAt, tooltipToursCompleted }) =>
      completedAt !== null &&
      !tooltipToursCompleted["first-draft"] &&
      Date.now() - Date.parse(completedAt) < NEW_FOR_DAYS * DAY_MS,
  });
  if (!isNew || isDismissed || guide) return null;

  const dismiss = () => {
    setIsDismissed(true);
    // Nothing on screen waits for this, so a failure is only reported.
    recordGuideFinished(orgId, "first-draft").catch(Sentry.captureException);
  };

  return (
    <Popover
      open
      onOpenChange={(open, details) => {
        if (!open && details.reason === "escape-key") dismiss();
      }}
    >
      <PopoverContent
        card
        anchor={publishButton}
        side="bottom"
        align="end"
        sideOffset={4}
        collisionPadding={16}
        initialFocus={false}
        aria-label="Publish when you’re ready"
        className="dg-coach"
        style={{ borderRadius: "var(--dg-radius-xl)" }}
      >
        <h2 className="dg-coach__title">Publish when you’re ready</h2>
        <p className="dg-coach__body">
          Only people who edit the schedule see these changes until then.
        </p>
        <div className="dg-coach__actions">
          <Button type="button" className="dg-btn dg-btn-primary" onClick={dismiss}>
            Got it
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
