import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { RealtimeErrorHooks } from "@dubgrid/realtime-core";

const captureException = vi.fn();
vi.mock("@/lib/sentry", () => ({
  captureException: (...args: unknown[]) => captureException(...args),
  addBreadcrumb: vi.fn(),
}));

let hooks: RealtimeErrorHooks = {};
vi.mock("@dubgrid/realtime-core", () => ({
  userTopic: (userId: string) => `user:${userId}`,
  subscribeToTableChanges: (_client: unknown, _listeners: unknown, given: RealtimeErrorHooks) => {
    hooks = given;
    return () => {};
  },
}));

vi.mock("@/features/account/client", () => ({ getBrowserSupabaseClient: () => ({}) }));

import { useNotificationsRealtime } from "./useNotificationsRealtime";

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

describe("useNotificationsRealtime error reporting", () => {
  it("reports a refused join but not a socket drop the client reconnects from", () => {
    const { unmount } = renderHook(() => useNotificationsRealtime({ userId: "user-1" }), {
      wrapper,
    });

    hooks.onError?.(new Error("socket closed: 1006"), 1);
    expect(captureException).not.toHaveBeenCalled();

    const refused = new Error(
      "Unauthorized: You do not have permissions to read from this Channel topic: user:user-1",
    );
    hooks.onError?.(refused, 2);
    expect(captureException).toHaveBeenCalledWith(refused, expect.anything());
    unmount();
  });
});
