"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchNeedsYouCount } from "@/features/dashboard/client";
import { queryKeys } from "@/lib/query-keys";

/**
 * The count beside Dashboard (item 63c): work waiting on you, which drops only
 * when it is answered. A new alert refreshes it through the notifications
 * key; answering a request refreshes it through the request list's.
 */
export function useNeedsYouCount(input: {
  userId: string | null;
  orgId: string | null;
  asUser: boolean;
  enabled: boolean;
}): number {
  const { userId, orgId, asUser, enabled } = input;
  const queryClient = useQueryClient();
  const ready = enabled && userId != null && orgId != null;
  const view = asUser ? "user" : "manager";
  const queryKey = ready
    ? queryKeys.notifications.needsYou(userId, orgId, view)
    : (["notifications", "none", "needsYou"] as const);

  const { data = 0 } = useQuery({
    queryKey,
    queryFn: () => fetchNeedsYouCount({ orgId: orgId!, asUser }),
    enabled: ready,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!ready) return;
    const cache = queryClient.getQueryCache();
    return cache.subscribe((event) => {
      if (event.type !== "updated") return;
      const action = (event as { action?: { type?: string } }).action;
      if (action?.type !== "invalidate") return;
      const key = event.query.queryKey;
      if (Array.isArray(key) && key[0] === "shiftRequests" && key[1] === orgId) {
        void queryClient.invalidateQueries({
          queryKey: queryKeys.notifications.needsYou(userId, orgId, view),
        });
      }
    });
  }, [ready, queryClient, userId, orgId, view]);

  return ready ? data : 0;
}
