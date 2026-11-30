import { useEffect, useRef } from "react";
import { subscribeToTableChanges, userTopic } from "@dubgrid/realtime-core";
import { getSupabaseClient } from "../../../shared/lib/supabase";

// Dedicated per-user notifications channel that reacts directly to realtime
// events (mirrors web's useNotificationsRealtime.ts + AlertsInboxPage's
// onChange wiring). The always-on useMobileAccountRealtimeInvalidation hook
// already invalidates the notifications query cache on the same table — this
// hook exists for screens that want a more latency-aware reaction (e.g.
// refetching immediately vs. waiting on the account hook's cache
// invalidation to trigger a background refetch).
export function useMobileNotificationsRealtimeTick({
  userId,
  disabled = false,
  onChange,
}: {
  userId: string | null;
  disabled?: boolean;
  onChange: () => void;
}) {
  // Screens pass a handler made fresh each render; reading it through a ref
  // keeps the channel joined, where rejoining every render dropped events in
  // between (F-152).
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!userId || disabled) return;

    const supabase = getSupabaseClient();
    if (
      !supabase ||
      typeof supabase.channel !== "function" ||
      typeof supabase.removeChannel !== "function"
    ) {
      return;
    }

    const notify = () => onChangeRef.current();
    return subscribeToTableChanges(
      supabase,
      [{ table: "notifications", topic: userTopic(userId), onEvent: notify }],
      {
        onReconnectAfterError: notify,
        onError: (error) => {
          console.error("Mobile notifications realtime channel error", error);
        },
      },
    );
  }, [disabled, userId]);
}
