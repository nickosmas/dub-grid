import { act, renderHook } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { RealtimeErrorHooks, TableChangeListener } from "@dubgrid/realtime-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const live = vi.hoisted(() => ({
  listeners: [] as TableChangeListener[],
  hooks: {} as RealtimeErrorHooks,
  unsubscribe: vi.fn(),
}));
vi.mock("@dubgrid/realtime-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@dubgrid/realtime-core")>()),
  subscribeToTableChanges: (
    _client: unknown,
    listeners: TableChangeListener[],
    hooks: RealtimeErrorHooks,
  ) => {
    live.listeners = listeners;
    live.hooks = hooks;
    return live.unsubscribe;
  },
}));
vi.mock("@/features/account/client", () => ({ getBrowserSupabaseClient: () => ({}) }));
vi.mock("@/lib/realtime-error-reporting", () => ({ reportRealtimeError: vi.fn() }));

import { usePlatformChanges } from "./usePlatformChanges";

const announce = (table: string) =>
  act(() => live.listeners.find((listener) => listener.table === table)!.onEvent(table, {}));

describe("usePlatformChanges", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    live.listeners = [];
    live.unsubscribe.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  function open(userId: string | null = "user-1") {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries").mockResolvedValue();
    return { invalidate, ...renderHook(() => usePlatformChanges(userId, client)) };
  }

  it("reads the switches again within seconds of a change, once for several together", () => {
    const { invalidate } = open();
    announce("platform_feature_flags");
    announce("platform_feature_flags");
    // The server's caches need a moment to clear everywhere.
    vi.advanceTimersByTime(900);
    expect(invalidate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(3_200);
    expect(invalidate.mock.calls).toEqual([[{ queryKey: ["featureFlags"] }]]);
  });

  it("reads the messages again in every organization's cache", () => {
    const { invalidate } = open();
    announce("platform_messages");
    vi.advanceTimersByTime(4_000);
    expect(invalidate.mock.calls).toEqual([[{ queryKey: ["platformMessages"] }]]);
  });

  it("catches up on both after the connection drops", () => {
    const { invalidate } = open();
    act(() => live.hooks.onReconnectAfterError?.());
    vi.advanceTimersByTime(4_000);
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it("checks the switches now and then even when it hears nothing", () => {
    const { invalidate } = open();
    vi.advanceTimersByTime(5 * 60_000 + 4_000);
    expect(invalidate.mock.calls).toEqual([[{ queryKey: ["featureFlags"] }]]);
  });

  it("listens only while signed in, and stops when the page closes", () => {
    open(null);
    expect(live.listeners).toEqual([]);
    const { invalidate, unmount } = open();
    announce("platform_feature_flags");
    unmount();
    vi.advanceTimersByTime(10 * 60_000);
    expect(live.unsubscribe).toHaveBeenCalledOnce();
    expect(invalidate).not.toHaveBeenCalled();
  });
});
