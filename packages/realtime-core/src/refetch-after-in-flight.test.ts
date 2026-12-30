import { describe, expect, it, vi } from "vitest";
import { refetchAfterInFlight } from "./refetch-after-in-flight";

function fetching(promise: Promise<unknown>) {
  const query = { queryKey: ["shifts", "org-1"], promise };
  return { query, client: { getQueryCache: () => ({ findAll: () => [query] }) } };
}

describe("refetchAfterInFlight", () => {
  it("reads a query again once, however many changes arrive during its fetch", async () => {
    let finish = () => {};
    const { client } = fetching(new Promise<void>((resolve) => (finish = resolve)));
    const refetch = vi.fn();

    refetchAfterInFlight(client, ["shifts"], refetch);
    refetchAfterInFlight(client, ["shifts"], refetch);
    expect(refetch).not.toHaveBeenCalled();
    finish();

    await vi.waitFor(() => expect(refetch).toHaveBeenCalledTimes(1));
    expect(refetch).toHaveBeenCalledWith(["shifts", "org-1"]);
  });

  it("reads again after a failed fetch, and for a change in a later fetch", async () => {
    const { client } = fetching(Promise.reject(new Error("offline")));
    const refetch = vi.fn();

    refetchAfterInFlight(client, ["shifts"], refetch);
    await vi.waitFor(() => expect(refetch).toHaveBeenCalledTimes(1));
    refetchAfterInFlight(client, ["shifts"], refetch);
    await vi.waitFor(() => expect(refetch).toHaveBeenCalledTimes(2));
  });
});
