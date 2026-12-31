"use client";

import { Button } from "@/components/Button";
import { Banner } from "@/components/ui/Banner";

/** Account requests that couldn't be loaded, so their absence never reads as none. */
export function PeopleRequestsLoadError({
  hasRequests,
  onRetry,
}: {
  /** An earlier load still shows, so what's on screen may be old. */
  hasRequests: boolean;
  onRetry: () => unknown;
}) {
  return (
    <Banner
      tone="warning"
      role="alert"
      action={
        <Button type="button" className="dg-btn dg-btn-secondary dg-btn-sm" onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {hasRequests
        ? "Couldn't update the requests. What you see may be out of date."
        : "Couldn't load the requests."}
    </Banner>
  );
}
