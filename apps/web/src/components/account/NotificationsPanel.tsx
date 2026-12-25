"use client";

import {
  NotificationPreferences,
  notificationCategoriesForRole,
} from "@/components/profile/NotificationPreferences";
import { useIsInSandbox } from "@/hooks";

interface NotificationsPanelProps {
  /** Gridmasters only see the "system" category. */
  isGridmaster: boolean;
  /** Billing & Payments is only shown to super_admins — billing events only target them. */
  isSuperAdmin: boolean;
}

export function NotificationsPanel({ isGridmaster, isSuperAdmin }: NotificationsPanelProps) {
  const isInSandbox = useIsInSandbox();
  return (
    <div className="dg-card-body" data-tour="profile-alerts">
      {isInSandbox && (
        <p className="dg-card-description mb-4">Exit Practice Mode to change these.</p>
      )}
      <NotificationPreferences
        visibleCategories={notificationCategoriesForRole({ isGridmaster, isSuperAdmin })}
        disabled={isInSandbox}
      />
    </div>
  );
}
