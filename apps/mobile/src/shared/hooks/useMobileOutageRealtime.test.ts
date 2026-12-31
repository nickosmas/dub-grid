import { act, renderHook } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const live = vi.hoisted(() => ({
  announce: null as null | (() => void),
  getOrgStatus: vi.fn(),
}));
vi.mock("@dubgrid/realtime-core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@dubgrid/realtime-core")>()),
  subscribeToTableChanges: (_client: unknown, [listener]: { onEvent: () => void }[]) => {
    live.announce = listener!.onEvent;
    return () => {
      live.announce = null;
    };
  },
}));
vi.mock("../lib/supabase", () => ({
  getSupabaseClient: () => ({ channel: () => {}, removeChannel: () => {} }),
}));
vi.mock("../lib/api", () => ({ getOrgStatus: live.getOrgStatus }));

import { clearAppOutage, reportAppOutage } from "../lib/app-outage";
import { useMobileOutageRealtime } from "./useMobileOutageRealtime";

function open(accessToken: string | null = "token-1") {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue();
  renderHook(() => useMobileOutageRealtime({ accessToken, queryClient }));
  return invalidate;
}

describe("useMobileOutageRealtime", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    live.announce = null;
    live.getOrgStatus.mockReset().mockRejectedValue(new Error("unavailable"));
  });
  afterEach(() => {
    vi.useRealTimers();
    act(() => clearAppOutage());
  });

  it("asks the server once while the app is on, so turning it off shows at once", () => {
    const invalidate = open();
    live.announce!();
    vi.advanceTimersByTime(4_000);
    expect(live.getOrgStatus).toHaveBeenCalledExactlyOnceWith("token-1");
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("reads every page again when a change comes during an outage", () => {
    const invalidate = open();
    act(() => reportAppOutage());
    live.announce!();
    vi.advanceTimersByTime(4_000);
    expect(invalidate).toHaveBeenCalledOnce();
    expect(live.getOrgStatus).not.toHaveBeenCalled();
  });

  it("doesn't listen before anyone signs in", () => {
    open(null);
    expect(live.announce).toBeNull();
  });
});
