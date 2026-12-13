import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const stored = { value: null as string | null };

vi.mock("../../../shared/lib/session", () => ({
  saveInvitedFirstName: vi.fn(async (name: string | null) => {
    stored.value = name;
  }),
  loadInvitedFirstName: vi.fn(async () => stored.value),
  clearInvitedFirstName: vi.fn(async () => {
    stored.value = null;
  }),
}));

describe("useInvitedFirstName", () => {
  beforeEach(() => {
    vi.resetModules();
    stored.value = null;
  });

  async function load() {
    return import("./invited-first-name");
  }

  it("stays null with no invite", async () => {
    const { useInvitedFirstName } = await load();
    const { result } = renderHook(() => useInvitedFirstName());
    await waitFor(() => expect(result.current).toBeNull());
  });

  it("has an invite opened this launch at once, and keeps it on the device", async () => {
    const { rememberInvitedFirstName, useInvitedFirstName } = await load();
    await rememberInvitedFirstName("  Aisha ");
    const { result } = renderHook(() => useInvitedFirstName());
    expect(result.current).toBe("Aisha");
    expect(stored.value).toBe("Aisha");
  });

  it("starts null, then reads a name an earlier launch stored", async () => {
    stored.value = "Robin";
    const { useInvitedFirstName } = await load();
    const { result } = renderHook(() => useInvitedFirstName());
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toBe("Robin"));
  });

  it("forgets the name once someone signs in", async () => {
    const { forgetInvitedFirstName, rememberInvitedFirstName, useInvitedFirstName } = await load();
    await rememberInvitedFirstName("Aisha");
    await forgetInvitedFirstName();
    const { result } = renderHook(() => useInvitedFirstName());
    await waitFor(() => expect(stored.value).toBeNull());
    expect(result.current).toBeNull();
  });
});
