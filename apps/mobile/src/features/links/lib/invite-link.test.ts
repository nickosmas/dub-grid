import { beforeEach, describe, expect, it, vi } from "vitest";

const lookupInvitation = vi.fn();
const saveLastOrg = vi.fn();
const saveInvitedFirstName = vi.fn();

vi.mock("../../../shared/lib/api", () => ({
  lookupInvitation: (...args: unknown[]) => lookupInvitation(...args),
}));
vi.mock("../../../shared/lib/session", () => ({
  saveLastOrg: (...args: unknown[]) => saveLastOrg(...args),
  saveInvitedFirstName: (...args: unknown[]) => saveInvitedFirstName(...args),
}));
vi.mock("../../../shared/lib/env", () => ({
  getMobileEnvConfig: () => ({ apiBaseUrl: "https://www.dubgrid.com/" }),
}));

import { getInvitedFirstName } from "../../onboarding/lib/invited-first-name";
import { inviteAcceptUrl, rememberInvite } from "./invite-link";

describe("rememberInvite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("remembers a live invite's organization for sign-in and the first name for the tour", async () => {
    lookupInvitation.mockResolvedValue({
      firstName: "Aisha",
      orgName: "Calm Haven",
      orgSlug: "calmhaven",
      expiresAt: "2026-12-20T00:00:00.000Z",
    });
    await rememberInvite("tok");
    expect(lookupInvitation).toHaveBeenCalledWith("tok");
    expect(saveLastOrg).toHaveBeenCalledWith({
      slug: "calmhaven",
      name: "Calm Haven",
      signedIn: false,
    });
    expect(saveInvitedFirstName).toHaveBeenCalledWith("Aisha");
    expect(getInvitedFirstName()).toBe("Aisha");
  });

  it("saves nothing for a dead token or no connection", async () => {
    lookupInvitation.mockRejectedValue(new Error("We couldn't find that invitation."));
    await expect(rememberInvite("dead")).resolves.toBeUndefined();
    expect(saveLastOrg).not.toHaveBeenCalled();
    expect(saveInvitedFirstName).not.toHaveBeenCalled();
  });
});

describe("inviteAcceptUrl", () => {
  it("opens the invite page on the app's own backend", () => {
    expect(inviteAcceptUrl("t 1", "a+b@x.com")).toBe(
      "https://www.dubgrid.com/accept-invite?token=t%201&email=a%2Bb%40x.com",
    );
    expect(inviteAcceptUrl("t", null)).toBe("https://www.dubgrid.com/accept-invite?token=t");
  });
});
