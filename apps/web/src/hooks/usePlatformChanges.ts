"use client";

import { useEffect } from "react";
import type { QueryClient } from "@tanstack/react-query";
import {
  EVERYONE_TOPIC,
  everyoneRefetchDelay,
  subscribeToTableChanges,
} from "@dubgrid/realtime-core";
import { getBrowserSupabaseClient } from "@/features/account/client";
import { queryKeys } from "@/lib/query-keys";
import { reportRealtimeError } from "@/lib/realtime-error-reporting";

type PlatformTable = "platform_feature_flags" | "platform_messages";

const KEYS: Record<PlatformTable, readonly unknown[]> = {
  platform_feature_flags: queryKeys.featureFlags(),
  platform_messages: queryKeys.platformMessagesAll(),
};

/** For a page whose live connection never heard the change. */
const BACKSTOP_MS = 5 * 60_000;

/**
 * Keeps an open page in step with what DubGrid switches off and back on, and
 * with its messages, so nobody has to refresh to see either.
 */
export function usePlatformChanges(userId: string | null, queryClient: QueryClient): void {
  useEffect(() => {
    if (!userId) return;
    const waiting = new Map<PlatformTable, ReturnType<typeof setTimeout>>();

    const refetchSoon = (table: PlatformTable) => {
      // Restarted, not kept: a second change must be read after it, not before.
      clearTimeout(waiting.get(table));
      waiting.set(
        table,
        setTimeout(() => {
          void queryClient.invalidateQueries({ queryKey: KEYS[table] });
        }, everyoneRefetchDelay()),
      );
    };

    const unsubscribe = subscribeToTableChanges<PlatformTable>(
      getBrowserSupabaseClient(),
      [
        { table: "platform_feature_flags", topic: EVERYONE_TOPIC, onEvent: refetchSoon },
        { table: "platform_messages", topic: EVERYONE_TOPIC, onEvent: refetchSoon },
      ],
      {
        onReconnectAfterError: () => {
          refetchSoon("platform_feature_flags");
          refetchSoon("platform_messages");
        },
        onError: (error, consecutiveErrorCount) => {
          reportRealtimeError(error, consecutiveErrorCount, "platform-changes");
        },
      },
    );
    // Messages already refetch on their own timer.
    const backstop = setInterval(() => {
      if (document.visibilityState === "visible") refetchSoon("platform_feature_flags");
    }, BACKSTOP_MS);

    return () => {
      unsubscribe();
      clearInterval(backstop);
      for (const timer of waiting.values()) clearTimeout(timer);
    };
  }, [queryClient, userId]);
}
