"use client";

import { useEffect } from "react";
import { Banner, BannerDismissButton } from "@/components/ui/Banner";
import { useCanSeeBilling, useIsInSandbox, usePermissions } from "@/hooks";
import { useClientFeatureFlags } from "@/hooks/useClientFeatureFlags";
import { useDismissibleBanner } from "@/hooks/useDismissibleBanner";
import { describeOutage } from "@/lib/feature-outage";

const EVERYONE = { canSeeBilling: true, canManageStaff: true, canOpenReports: true };

/** What this person should be told is off across the app, if anything. */
export function useOutage() {
  const flags = useClientFeatureFlags();
  const perms = usePermissions();
  const inSandbox = useIsInSandbox();
  const canSeeBilling = useCanSeeBilling(perms.isSuperAdmin);
  // Neither the test sandbox nor View as a User is the real app being used.
  if (perms.isLoading || inSandbox || perms.isUserViewActive) return null;
  return describeOutage(flags, {
    canSeeBilling,
    canManageStaff: perms.isSuperAdmin || perms.canManageEmployees,
    canOpenReports: perms.isSuperAdmin || perms.canViewReports,
  });
}

/**
 * One quiet strip under the header for everything DubGrid has switched off.
 * It scrolls away with the page, and closing it lasts until something else
 * goes off.
 */
export default function OutageBanner() {
  const outage = useOutage();
  const signature = outage?.features.join(",") ?? null;
  const { isDismissed, dismiss, reset } = useDismissibleBanner("outage", signature, coversOutage);

  // What came back is forgotten, so the same feature going off again is news.
  // Read from the switches, not from what shows: loading, Practice Mode and
  // View as a User hide the banner without anything coming back.
  const flags = useClientFeatureFlags();
  const allBack = describeOutage(flags, EVERYONE) === null;
  useEffect(() => {
    if (allBack) reset();
    else if (isDismissed) dismiss();
  }, [allBack, signature, isDismissed, dismiss, reset]);

  if (!outage || isDismissed) return null;

  return (
    <Banner
      tone="warning"
      layout="strip"
      role="status"
      className="no-print"
      action={<BannerDismissButton onClick={dismiss} />}
    >
      {outage.message}
    </Banner>
  );
}

/** Something coming back leaves a closed banner closed. */
function coversOutage(dismissed: string, current: string): boolean {
  const known = new Set(dismissed.split(","));
  return current.split(",").every((feature) => known.has(feature));
}
