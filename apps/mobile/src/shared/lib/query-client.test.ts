import { describe, expect, it } from "vitest";
import { ApiResponseError } from "@dubgrid/api-client";
import { onlineManager } from "@tanstack/react-query";
import { queryClient, shouldRetryMobileQuery } from "./query-client";

const refused = (status: number) => new ApiResponseError("Request failed", status, null);

describe("a change made offline", () => {
  it("fails at once instead of waiting unsent", async () => {
    onlineManager.setOnline(false);
    try {
      const mutation = queryClient.getMutationCache().build(queryClient, {
        mutationFn: async () => {
          throw new TypeError("Network request failed");
        },
      });
      await expect(mutation.execute(undefined)).rejects.toThrow("Network request failed");
      expect(mutation.state.isPaused).toBe(false);
    } finally {
      onlineManager.setOnline(true);
    }
  });
});

describe("shouldRetryMobileQuery", () => {
  it.each([401, 403, 404])("does not retry HTTP %i", (status) => {
    expect(shouldRetryMobileQuery(0, refused(status))).toBe(false);
  });

  it("retries a server failure twice", () => {
    expect(shouldRetryMobileQuery(0, refused(503))).toBe(true);
    expect(shouldRetryMobileQuery(1, refused(503))).toBe(true);
    expect(shouldRetryMobileQuery(2, refused(503))).toBe(false);
  });

  it("retries a dropped connection twice, as a server failure", () => {
    const dropped = new TypeError("Network request failed");
    expect(shouldRetryMobileQuery(0, dropped)).toBe(true);
    expect(shouldRetryMobileQuery(1, dropped)).toBe(true);
    expect(shouldRetryMobileQuery(2, dropped)).toBe(false);
  });

  it("does not retry a request that ran out its deadline", () => {
    const timedOut = new Error("This is taking longer than it should. Try again.");
    timedOut.name = "MobileRequestTimeoutError";
    expect(shouldRetryMobileQuery(0, timedOut)).toBe(false);
  });
});
