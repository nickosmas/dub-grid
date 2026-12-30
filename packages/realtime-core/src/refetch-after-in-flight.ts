interface WatchedQuery {
  queryKey: readonly unknown[];
  promise?: Promise<unknown>;
}

interface QueryClientLike {
  getQueryCache(): {
    findAll(filters: { queryKey: readonly unknown[]; fetchStatus: "fetching" }): WatchedQuery[];
  };
}

const waiting = new WeakSet<WatchedQuery>();

/**
 * Asks for one more read of each query under `queryKey` that is being fetched
 * right now, once that fetch settles. Keeping a fetch in flight avoids sending
 * it again for every change in a burst, but its answer may predate the change
 * just heard and would then read as fresh. However many changes arrive
 * meanwhile, each query is read once more.
 */
export function refetchAfterInFlight(
  queryClient: QueryClientLike,
  queryKey: readonly unknown[],
  refetch: (exactKey: readonly unknown[]) => void,
): void {
  for (const query of queryClient.getQueryCache().findAll({ queryKey, fetchStatus: "fetching" })) {
    if (waiting.has(query) || !query.promise) continue;
    waiting.add(query);
    const again = () => {
      waiting.delete(query);
      refetch(query.queryKey);
    };
    query.promise.then(again, again);
  }
}
