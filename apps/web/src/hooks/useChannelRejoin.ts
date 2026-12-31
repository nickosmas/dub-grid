"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getBrowserSupabaseClient } from "@/features/account/client";

const FIRST_DELAY_MS = 2_000;
const MAX_DELAY_MS = 60_000;

/**
 * The server closes a channel whose token ran out, and the Supabase client
 * never rejoins one that closed. `attempt` goes up when it is time to join
 * again: put it in the effect that opens the channel.
 */
export function useChannelRejoin(): { attempt: number; rejoin: () => void } {
  const [attempt, setAttempt] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const failuresRef = useRef(0);
  const lastRejoinAtRef = useRef(0);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    },
    [],
  );

  const rejoin = useCallback(() => {
    if (timerRef.current) return;
    if (Date.now() - lastRejoinAtRef.current > 2 * MAX_DELAY_MS) failuresRef.current = 0;
    const delay = Math.min(MAX_DELAY_MS, FIRST_DELAY_MS * 2 ** failuresRef.current);
    failuresRef.current += 1;
    const timer = setTimeout(() => {
      const join = () => {
        if (timerRef.current !== timer) return;
        timerRef.current = null;
        lastRejoinAtRef.current = Date.now();
        setAttempt((current) => current + 1);
      };
      // Joining with the token that just ran out would only be refused.
      void getBrowserSupabaseClient().realtime.setAuth().then(join, join);
    }, delay);
    timerRef.current = timer;
  }, []);

  return { attempt, rejoin };
}
