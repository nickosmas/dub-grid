"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import OnboardingHoldingCard from "./OnboardingHoldingCard";
import { settleWithRequestTimeout } from "@/lib/fetch-with-timeout";

interface OrganizationBootstrapRecoveryProps {
  onRetry: () => Promise<void>;
  automaticallyRetry?: boolean;
}

const RETRY_DEADLINE_MS = 15_000;

/**
 * The organization bootstrap is the one request the authenticated shell cannot
 * operate without. Keep an exhausted retry here, before any onboarding step
 * that relies on `org`, so a transient failure never becomes an empty shell.
 */
export default function OrganizationBootstrapRecovery({
  onRetry,
  automaticallyRetry = true,
}: OrganizationBootstrapRecoveryProps) {
  const [retrying, setRetrying] = useState(false);
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const onlineRef = useRef(online);
  const retryInFlight = useRef<Promise<void> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const retry = useCallback(async () => {
    if (retryInFlight.current) return retryInFlight.current;
    setRetrying(true);
    const current = settleWithRequestTimeout(Promise.resolve().then(onRetry), RETRY_DEADLINE_MS)
      .catch(() => undefined)
      .finally(() => {
        if (retryInFlight.current === current) retryInFlight.current = null;
        if (mounted.current) setRetrying(false);
      });
    retryInFlight.current = current;
    return current;
  }, [onRetry]);

  useEffect(() => {
    const markOnline = () => {
      const reconnected = !onlineRef.current;
      onlineRef.current = true;
      setOnline(true);
      if (reconnected && automaticallyRetry) void retry();
    };
    const markOffline = () => {
      onlineRef.current = false;
      setOnline(false);
    };
    window.addEventListener("online", markOnline);
    window.addEventListener("offline", markOffline);
    return () => {
      window.removeEventListener("online", markOnline);
      window.removeEventListener("offline", markOffline);
    };
  }, [automaticallyRetry, retry]);

  return (
    <OnboardingHoldingCard
      heading="Getting things ready"
      message={
        online
          ? "This usually takes a few seconds. If it doesn\u2019t, try again."
          : "You\u2019re offline. We\u2019ll continue when you\u2019re connected again."
      }
      actionLabel="Try again"
      onAction={retry}
      actionLoading={retrying}
    />
  );
}
