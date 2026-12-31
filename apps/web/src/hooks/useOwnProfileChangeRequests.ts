"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchOwnProfileChangeRequests,
  type ProfileChangeRequest,
} from "@/features/account/client";
import { queryKeys } from "@/lib/query-keys";

const NONE: ProfileChangeRequest[] = [];

/** The signed-in person's own profile requests, kept current as each is answered. */
export function useOwnProfileChangeRequests(orgId: string | null, enabled: boolean) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.org.ownChangeRequests(orgId ?? ""),
    queryFn: async () => (await fetchOwnProfileChangeRequests(orgId!)).requests,
    enabled: Boolean(orgId) && enabled,
  });

  /** Puts in a request just sent or changed, ahead of the next read. */
  const putRequest = useCallback(
    (request: ProfileChangeRequest) => {
      if (!orgId) return;
      queryClient.setQueryData<ProfileChangeRequest[]>(
        queryKeys.org.ownChangeRequests(orgId),
        (current = []) =>
          current.some((entry) => entry.id === request.id)
            ? current.map((entry) => (entry.id === request.id ? request : entry))
            : [request, ...current],
      );
    },
    [orgId, queryClient],
  );

  return { requests: enabled ? (query.data ?? NONE) : NONE, putRequest };
}
