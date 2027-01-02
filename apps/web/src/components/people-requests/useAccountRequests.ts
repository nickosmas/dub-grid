import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchPeopleProfileChangeRequests } from "@/features/account/client";
import { queryKeys } from "@/lib/query-keys";

export function useWaitingAccountRequests(orgId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.org.peopleChangeRequests(orgId, "pending"),
    queryFn: async () => (await fetchPeopleProfileChangeRequests(orgId, "pending")).requests,
    enabled,
  });
}

export function usePastAccountRequests(orgId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.org.peopleChangeRequests(orgId, "past"),
    queryFn: async () => (await fetchPeopleProfileChangeRequests(orgId, "past")).requests,
    enabled,
  });
}

export interface AccountRequestPresence {
  /** Someone has asked at least once, or we couldn't find out. */
  hasAny: boolean;
  /** Undefined until it is known. */
  waitingCount: number | undefined;
  /** False while it is still being looked up. */
  isSettled: boolean;
}

/** Whether anyone has ever made an account request: until then, nothing offers them. */
export function useAccountRequestPresence(orgId: string, enabled = true): AccountRequestPresence {
  const waiting = useWaitingAccountRequests(orgId, enabled);
  const waitingCount = waiting.data?.length;
  const past = usePastAccountRequests(orgId, enabled && waitingCount === 0);
  const found =
    Boolean(waitingCount) || Boolean(past.data?.length) || waiting.isError || past.isError;
  // Answering the last one waiting leaves a moment before the past is read.
  const [wasFound, setWasFound] = useState(false);
  if (found && !wasFound) setWasFound(true);
  const hasAny = found || wasFound;
  return { hasAny, waitingCount, isSettled: hasAny || past.isSuccess };
}
