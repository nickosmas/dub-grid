"use client";

import { useQuery } from "@tanstack/react-query";
import { StatusPill } from "@/components/ui/status-pill";
import { fetchPlatformFeatureFlags } from "@/features/gridmaster/client";
import { PLATFORM_SWITCHES } from "@/features/gridmaster/platform-switches";
import { queryKeys } from "@/lib/query-keys";
import { usePortal } from "./navigation";
import { isDown, usePlatformHealth } from "./PlatformHealth";
import { PortalSection } from "./PortalFigures";
import { PlainTable, TableSkeleton } from "./PortalTable";

/** How many of the switched features and jobs are on. A switch nobody touched is on. */
export function usePlatformJobs(enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.gridmaster.platformFlags(),
    queryFn: fetchPlatformFeatureFlags,
    enabled,
    select: ({ flags }) => {
      const off = new Set(flags.filter((flag) => !flag.enabled).map((flag) => flag.key));
      const jobs = PLATFORM_SWITCHES.filter((entry) => entry.kind === "job");
      return {
        jobs: jobs.length,
        jobsOn: jobs.filter((entry) => !off.has(entry.key)).length,
        featuresOff: PLATFORM_SWITCHES.filter(
          (entry) => entry.kind === "feature" && off.has(entry.key),
        ).map((entry) => entry.label),
      };
    },
  });
}

/** Whether the services DubGrid stands on answer, in a line each. */
export function ServiceHealth() {
  const { go } = usePortal();
  const health = usePlatformHealth();
  const services = [
    { name: "Database", check: health.data?.db },
    { name: "Redis", check: health.data?.redis },
  ];
  return (
    <PortalSection
      title="Service health"
      action={{ label: "Open", onClick: () => go({ page: "platform" }) }}
    >
      {health.isLoading ? (
        <TableSkeleton rows={2} />
      ) : (
        <PlainTable
          label="Service health"
          rows={services}
          rowKey={(service) => service.name}
          columns={[
            { id: "name", label: "Service", cell: (service) => service.name },
            {
              id: "status",
              label: "Status",
              cell: ({ check }) =>
                isDown(check) ? (
                  <StatusPill tone="danger">Down</StatusPill>
                ) : check?.status === "ok" ? (
                  <StatusPill tone="success">Working</StatusPill>
                ) : (
                  <StatusPill>{check ? "Not set up" : "Not reported"}</StatusPill>
                ),
            },
            {
              id: "latency",
              label: "Answered in",
              align: "right",
              cell: ({ check }) => (check?.latencyMs === undefined ? "" : `${check.latencyMs} ms`),
            },
          ]}
        />
      )}
    </PortalSection>
  );
}
