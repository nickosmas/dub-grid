"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useOrganizationData, useOrgClaims } from "@/hooks";
import * as Sentry from "@/lib/sentry";

/** The organization's name, from the token first so it paints without the bootstrap. */
export function useOnboardingOrgName(): string | null {
  const { org } = useOrganizationData();
  const { orgName } = useOrgClaims();
  return orgName ?? org?.name ?? null;
}

/**
 * Completes onboarding, then opens `destination`. Completion is recorded first
 * so the destination's gate already reads it and never shows the wizard again.
 */
export function useFinishOnboarding(onComplete: () => Promise<void>, destination: string) {
  const router = useRouter();
  const [finishing, setFinishing] = useState(false);

  async function finish(afterwards?: () => void) {
    setFinishing(true);
    try {
      await onComplete();
      router.push(destination);
      afterwards?.();
    } catch (err) {
      Sentry.captureException(err);
      toast.error("Something went wrong. Try again.");
      setFinishing(false);
    }
  }

  return { finish, finishing };
}
