import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { parseRequestSearch, searchRequests, suggestRequestSearch } from "@dubgrid/domain";
import {
  fetchShiftRequestHistory,
  type ShiftRequestHistoryCursor,
} from "@/features/schedule/client/api";
import { queryKeys } from "@/lib/query-keys";
import type { ShiftRequest } from "@/types";

const SEARCH_DELAY_MS = 250;
const WAITING_PREVIEW = 8;
const PAST_PREVIEW = 5;
const PAST_STEP = 10;

interface RequestSearchOptions {
  orgId: string | null;
  assignmentNameMap: Map<number, string>;
  timeZone: string;
  todayIso: string;
  /** Every active request the panel holds, soonest shift first. */
  active: readonly ShiftRequest[];
  /** The shifts, jobs, areas and absence a request shows. */
  namesOf: (request: ShiftRequest) => Array<string | null | undefined>;
  /** Names a misspelled word may have meant, beside those on the requests. */
  knownNames: ReadonlyArray<string>;
}

/**
 * One search over everything: the active requests already here, and the
 * decided ones, which the server searches and pages.
 */
export function useRequestSearch({
  orgId,
  assignmentNameMap,
  timeZone,
  todayIso,
  active,
  namesOf,
  knownNames,
}: RequestSearchOptions) {
  const [search, setSearchText] = useState("");
  const [sent, setSent] = useState("");
  const [allWaiting, setAllWaiting] = useState(false);
  const [pastShown, setPastShown] = useState(PAST_PREVIEW);
  const typed = search.trim();
  useEffect(() => {
    const timer = setTimeout(() => setSent(typed), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const setSearch = (next: string) => {
    setSearchText(next);
    setAllWaiting(false);
    setPastShown(PAST_PREVIEW);
  };

  const terms = useMemo(() => parseRequestSearch(search, todayIso), [search, todayIso]);
  const waiting = typed ? searchRequests(active, terms, namesOf) : [];

  const pastQuery = useInfiniteQuery({
    queryKey: [...queryKeys.shiftRequests.all(orgId ?? "none"), "search", sent, timeZone],
    queryFn: ({ pageParam }) =>
      fetchShiftRequestHistory(
        orgId!,
        assignmentNameMap,
        { timeZone, sort: "newest", search: sent },
        pageParam,
      ),
    initialPageParam: null as ShiftRequestHistoryCursor | null,
    getNextPageParam: (page) => page.nextCursor,
    // The last matches stay up while the next letter's load.
    placeholderData: keepPreviousData,
    enabled: Boolean(orgId) && sent !== "" && typed !== "",
    staleTime: 60_000,
  });
  const pages = pastQuery.data?.pages;
  const past = useMemo(() => pages?.flatMap((page) => page.requests) ?? [], [pages]);
  const pastCount = Math.max(pages?.[0]?.counts?.all ?? 0, past.length);

  const isSettled = sent === typed && !pastQuery.isPending && !pastQuery.isPlaceholderData;
  const nothingFound = isSettled && !pastQuery.isError && waiting.length + past.length === 0;

  return {
    search,
    setSearch,
    typed,
    isSearching: typed !== "",
    isSettled,
    nothingFound,
    meant: nothingFound
      ? suggestRequestSearch(
          typed,
          [
            ...knownNames,
            ...active.flatMap((request) => [
              request.requesterName,
              request.targetName,
              ...namesOf(request),
            ]),
          ],
          todayIso,
        )
      : null,
    waiting: {
      count: waiting.length,
      requests: allWaiting ? waiting : waiting.slice(0, WAITING_PREVIEW),
      hasMore: !allWaiting && waiting.length > WAITING_PREVIEW,
      showAll: () => setAllWaiting(true),
    },
    past: {
      count: pastCount,
      requests: past.slice(0, pastShown),
      hasMore: pastCount > pastShown,
      failed: pastQuery.isError,
      retry: () => void pastQuery.refetch(),
      showMore: () => {
        const next = pastShown + PAST_STEP;
        setPastShown(next);
        if (next > past.length && pastQuery.hasNextPage) void pastQuery.fetchNextPage();
      },
    },
  };
}
