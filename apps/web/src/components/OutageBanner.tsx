"use client";

import { Banner } from "@/components/ui/Banner";
import { useCanSeeBilling, useIsInSandbox, usePermissions } from "@/hooks";
import { useClientFeatureFlags } from "@/hooks/useClientFeatureFlags";
import { describeOutage } from "@/lib/feature-outage";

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
 * One quiet strip under the header for everything DubGrid has switched off. It
 * scrolls away with the page and has no close: it goes when the feature is back.
 */
export default function OutageBanner() {
  const outage = useOutage();
  if (!outage) return null;

  return (
    <Banner tone="warning" icon="road" layout="strip" role="status" className="no-print">
      {outage.message}
    </Banner>
  );
}
