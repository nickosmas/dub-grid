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

describe("invited first name", () => {
  beforeEach(() => {
    vi.resetModules();
    stored.value = null;
  });

  async function load() {
    return import("./invited-first-name");
  }

  it("is null until an invite gives one", async () => {
    const { getInvitedFirstName, primeInvitedFirstName } = await load();
    await primeInvitedFirstName();
    expect(getInvitedFirstName()).toBeNull();
  });

  it("returns an invite's name at once and keeps it on the device", async () => {
    const { getInvitedFirstName, rememberInvitedFirstName } = await load();
    await rememberInvitedFirstName("  Aisha ");
    expect(getInvitedFirstName()).toBe("Aisha");
    expect(stored.value).toBe("Aisha");
  });

  it("reads a name an earlier launch stored", async () => {
    stored.value = "Robin";
    const { getInvitedFirstName, primeInvitedFirstName } = await load();
    await primeInvitedFirstName();
    expect(getInvitedFirstName()).toBe("Robin");
  });

  it("forgets the name once someone signs in", async () => {
    const { forgetInvitedFirstName, getInvitedFirstName, rememberInvitedFirstName } = await load();
    await rememberInvitedFirstName("Aisha");
    await forgetInvitedFirstName();
    expect(getInvitedFirstName()).toBeNull();
    expect(stored.value).toBeNull();
  });
});
