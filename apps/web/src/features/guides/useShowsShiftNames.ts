import { useQuery } from "@tanstack/react-query";
import {
  getOrganizationBootstrapQueryPolicy,
  type OrganizationBootstrap,
} from "@/features/organization/client/api";
import { queryKeys } from "@/lib/query-keys";

/** Whether this organization's Schedule names each shift in full rather than by code. */
export function useShowsShiftNames(): boolean {
  const { data } = useQuery<OrganizationBootstrap, Error, boolean>({
    queryKey: queryKeys.org.bootstrap(),
    ...getOrganizationBootstrapQueryPolicy(),
    select: ({ org }) => org?.shiftDisplayMode === "name",
  });
  return data ?? false;
}
