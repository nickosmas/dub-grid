"use client";

import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { reportRealtimeError } from "@/lib/realtime-error-reporting";
import { broadcastInvalidation } from "@/lib/cache-broadcast";
import { liveUpdatesOrgId } from "@/lib/organization-view-cookie";
import { queryKeys } from "@/lib/query-keys";
import { orgTopic, subscribeToTableChanges } from "@dubgrid/realtime-core";
import { getBrowserSupabaseClient } from "@/features/account/client";

export function getBillingRealtimeInvalidationKeys(orgId: string): readonly unknown[][] {
  return [
    [...queryKeys.org.billing(orgId)],
    [...queryKeys.org.bootstrap()],
    [...queryKeys.org.detail(orgId)],
  ];
}

export function useBillingRealtimeInvalidation(orgId: string | null) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!orgId || !liveUpdatesOrgId(orgId)) return;

    const invalidateBilling = () => {
      for (const queryKey of getBillingRealtimeInvalidationKeys(orgId)) {
        void queryClient.invalidateQueries({ queryKey });
        broadcastInvalidation(queryKey);
      }
    };

    return subscribeToTableChanges(
      getBrowserSupabaseClient(),
      [
        { table: "organizations", topic: orgTopic(orgId), onEvent: invalidateBilling },
        { table: "subscriptions", topic: orgTopic(orgId), onEvent: invalidateBilling },
      ],
      {
        onReconnectAfterError: invalidateBilling,
        onError: (error, consecutiveErrorCount) => {
          reportRealtimeError(error, consecutiveErrorCount, "billing");
        },
      },
    );
  }, [orgId, queryClient]);
}
