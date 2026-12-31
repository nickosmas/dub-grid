import { useEffect, useRef } from "react";
import type { QueryClient } from "@tanstack/react-query";
import {
  EVERYONE_TOPIC,
  everyoneRefetchDelay,
  subscribeToTableChanges,
} from "@dubgrid/realtime-core";
import { getOrgStatus } from "../lib/api";
import { isAppOutage } from "../lib/app-outage";
import { getSupabaseClient } from "../lib/supabase";

/**
 * Covers or uncovers an open app when DubGrid turns it off or back on. Any
 * answer from the server settles which (`api.ts`), so while the app is on one
 * small request asks, and during an outage every page reads again.
 */
export function useMobileOutageRealtime({
  accessToken,
  queryClient,
}: {
  accessToken: string | null;
  queryClient: QueryClient;
}) {
  // Read when a change lands, so a refreshed token doesn't rejoin the channel.
  const accessTokenRef = useRef(accessToken);
  useEffect(() => {
    accessTokenRef.current = accessToken;
  }, [accessToken]);
  const hasToken = accessToken !== null;

  useEffect(() => {
    if (!hasToken) return;
    const supabase = getSupabaseClient();
    if (
      !supabase ||
      typeof supabase.channel !== "function" ||
      typeof supabase.removeChannel !== "function"
    ) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const askSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const token = accessTokenRef.current;
        if (!token) return;
        if (isAppOutage()) void queryClient.invalidateQueries();
        else void getOrgStatus(token).catch(() => undefined);
      }, everyoneRefetchDelay());
    };

    const unsubscribe = subscribeToTableChanges(
      supabase,
      [{ table: "platform_feature_flags", topic: EVERYONE_TOPIC, onEvent: askSoon }],
      { onReconnectAfterError: askSoon },
    );
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [hasToken, queryClient]);
}
