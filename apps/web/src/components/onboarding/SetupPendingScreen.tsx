"use client";

import { useEffect } from "react";
import OnboardingHoldingCard from "./OnboardingHoldingCard";

const RECHECK_INTERVAL_MS = 30_000;

/**
 * Shown to authenticated members who can't advance org config - regular users
 * and admins without any manage-* permission - while the organization is not
 * open to them yet: its configuration is incomplete, or no admin has finished
 * their own onboarding. Blocks the app until that changes.
 */
export default function SetupPendingScreen() {
  // A reload is what re-decides this, since the answer comes from the
  // organization bootstrap the whole tree is built on.
  useEffect(() => {
    const interval = setInterval(() => window.location.reload(), RECHECK_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  return (
    <OnboardingHoldingCard
      heading="Setup in progress"
      message="Your administrator is still setting up this organization. You'll be able to get in as soon as they finish."
      actionLabel="Check again"
      onAction={() => window.location.reload()}
    />
  );
}
