"use client";

import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";

/** Requests that couldn't be loaded, so their absence never reads as none. */
export function RequestsLoadError({
  hasRequests,
  onRetry,
  className,
}: {
  /** An earlier load still shows, so what's on screen may be old. */
  hasRequests: boolean;
  onRetry: () => unknown;
  className?: string;
}) {
  return (
    <Banner
      tone="warning"
      role="alert"
      className={className}
      action={
        <Button type="button" className="dg-btn dg-btn-secondary dg-btn-sm" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      <span>
        {hasRequests
          ? "We couldn't update the shift requests. What you see may be out of date."
          : "We couldn't load the shift requests."}
      </span>
    </Banner>
  );
}
