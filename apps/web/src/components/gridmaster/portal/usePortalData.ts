"use client";

import { useQuery } from "@tanstack/react-query";
import {
  fetchGridmasterOrgHealth,
  fetchOrganizationNames,
  fetchPlatformOrganization,
  fetchPlatformOrganizations,
  type TenantStats,
} from "@/features/gridmaster/client";
import { gridmasterDashboardQueryOptions } from "@/features/gridmaster/queries";
import { queryKeys } from "@/lib/query-keys";
import { usePortal } from "./navigation";

/** Every organization by name and state, for the roles that look them up. */
export function usePortalOrganizations() {
  const { can } = usePortal();
  return useQuery({
    queryKey: queryKeys.gridmaster.allOrganizations(),
    queryFn: () => fetchPlatformOrganizations().then((result) => result.organizations),
    enabled: can("organizations.lookup"),
    staleTime: 30_000,
  });
}

/** Every organization by name, for any list that narrows to one. */
export function useOrganizationNames() {
  return useQuery({
    queryKey: queryKeys.gridmaster.organizationNames(),
    queryFn: () => fetchOrganizationNames().then((result) => result.organizations),
    staleTime: 30_000,
  });
}

/** An organization's name in a table that spans them all. */
export function useOrganizationNamer(): (orgId: string | null) => string {
  const { data } = useOrganizationNames();
  const names = new Map((data ?? []).map(({ id, name }) => [id, name]));
  return (orgId) => (orgId ? (names.get(orgId) ?? (data ? "Unknown" : "")) : "None");
}

/** One organization in full, for whoever sets it up. */
export function usePortalOrganization(orgId: string) {
  const { can } = usePortal();
  return useQuery({
    queryKey: queryKeys.gridmaster.org(orgId),
    queryFn: () => fetchPlatformOrganization(orgId),
    enabled: can("organizations.read"),
    staleTime: 30_000,
  });
}

/** Full organizations and their counts. The Owner's alone, like the numbers they feed. */
export function useOwnerDashboard() {
  const { can } = usePortal();
  const query = useQuery({
    ...gridmasterDashboardQueryOptions(),
    enabled: can("numbers.read"),
  });
  const stats = new Map<string, TenantStats>(
    (query.data?.stats ?? []).map((stat) => [stat.orgId, stat]),
  );
  return { query, stats };
}

/** One organization's counts, setup and risks, as the team's own tools read them. */
export function usePortalOrganizationHealth(orgId: string) {
  return useQuery({
    queryKey: queryKeys.gridmaster.orgHealth(orgId),
    queryFn: () =>
      fetchGridmasterOrgHealth({ orgId }).then((result) => result.organizations[0] ?? null),
    staleTime: 30_000,
  });
}
