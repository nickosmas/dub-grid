"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { BrandLoadingScreen } from "@/components/BrandLoadingScreen";
import OnboardingHoldingCard from "@/components/onboarding/OnboardingHoldingCard";
import { fetchAccountIdentity } from "@/features/account/client";

const POLL_INTERVAL_MS = 15_000;
// About five minutes: someone still waiting after that has Check again.
const MAX_POLLS = 20;

export default function OnboardingPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!isAuthLoading && !user) router.replace("/login");
  }, [user, isAuthLoading, router]);

  // An invitation accepted elsewhere lands here without a reload.
  useEffect(() => {
    if (!user) return;
    let polls = 0;
    pollRef.current = setInterval(async () => {
      polls += 1;
      if (polls > MAX_POLLS) {
        if (pollRef.current) clearInterval(pollRef.current);
        return;
      }
      setChecking(true);
      try {
        const identity = await fetchAccountIdentity();
        if (identity.hasOrganizationMembership) {
          if (pollRef.current) clearInterval(pollRef.current);
          window.location.reload();
          return;
        }
      } catch {
        // The next interval tries again.
      } finally {
        setChecking(false);
      }
    }, POLL_INTERVAL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [user]);

  if (isAuthLoading || !user) return <BrandLoadingScreen animation="breathe" />;

  return (
    <OnboardingHoldingCard
      heading="You’re not in an organization yet"
      message={
        <>
          Ask your administrator to invite you, then check again. Setting up a new facility?{" "}
          <a href="mailto:support@dubgrid.com" className="dg-auth-sentence-link">
            Contact us
          </a>
          .
        </>
      }
      actionLabel="Check again"
      onAction={() => window.location.reload()}
      actionLoading={checking}
    />
  );
}
