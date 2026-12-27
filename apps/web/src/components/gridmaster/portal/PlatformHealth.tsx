"use client";

import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { FactRow, PortalCard, PortalLoadingRows } from "./PortalCard";

interface HealthCheck {
  status: string;
  latencyMs?: number;
  error?: string;
}

/** The public health check, which answers 503 with the same body when something is down. */
async function fetchPlatformHealth(): Promise<Record<string, HealthCheck>> {
  const response = await fetch("/api/health", { cache: "no-store" });
  const body = (await response.json()) as { checks?: Record<string, HealthCheck> };
  return body.checks ?? {};
}

export function usePlatformHealth(enabled = true) {
  return useQuery({
    queryKey: queryKeys.gridmaster.platformHealth(),
    queryFn: fetchPlatformHealth,
    enabled,
    staleTime: 60_000,
    refetchInterval: 60_000,
  });
}

export function isDown(check: HealthCheck | undefined): boolean {
  return check?.status === "error";
}

function describe(check: HealthCheck | undefined): string {
  if (!check) return "Not reported";
  if (check.status === "unconfigured") return "Not set up here";
  if (isDown(check)) return `Down. ${check.error ?? "It did not respond."}`;
  return check.latencyMs === undefined ? "Working" : `Working, answered in ${check.latencyMs} ms`;
}

export function PlatformHealth() {
  const health = usePlatformHealth();
  return (
    <PortalCard title="Health">
      {health.isLoading ? (
        <PortalLoadingRows rows={2} />
      ) : health.error ? (
        <FactRow label="DubGrid" tone="danger">
          We couldn&apos;t reach the health check.
        </FactRow>
      ) : (
        <>
          <FactRow label="Database" tone={isDown(health.data?.db) ? "danger" : "neutral"}>
            {describe(health.data?.db)}
          </FactRow>
          <FactRow label="Redis" tone={isDown(health.data?.redis) ? "danger" : "neutral"}>
            {describe(health.data?.redis)}
          </FactRow>
        </>
      )}
    </PortalCard>
  );
}
