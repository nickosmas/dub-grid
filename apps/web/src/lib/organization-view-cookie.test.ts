import { afterEach, describe, expect, it } from "vitest";
import {
  changeFailedMessage,
  liveUpdatesOrgId,
  ORGANIZATION_VIEW_COOKIE_NAME,
  selfUserId,
} from "./organization-view-cookie";

function openView(personId: string | null, expiresAt = new Date(Date.now() + 60_000)) {
  const view = {
    sessionId: "session-1",
    organizationName: "Calm Haven",
    role: "user",
    personName: personId && "Carol Henderson",
    personId,
    expiresAt: expiresAt.toISOString(),
  };
  document.cookie = `${ORGANIZATION_VIEW_COOKIE_NAME}=${encodeURIComponent(JSON.stringify(view))}; path=/`;
}

describe("a browser viewing an organization", () => {
  afterEach(() => {
    document.cookie = `${ORGANIZATION_VIEW_COOKIE_NAME}=; path=/; max-age=0`;
  });

  it("reads shifts as the followed person's, and as your own otherwise", () => {
    expect(selfUserId("me")).toBe("me");
    openView(null);
    expect(selfUserId("me")).toBe("me");
    openView("carol");
    expect(selfUserId("me")).toBe("carol");
  });

  it("says a failed change was refused because the session is view only", () => {
    expect(changeFailedMessage("We couldn't save that.")).toBe("We couldn't save that.");
    openView(null);
    expect(changeFailedMessage("We couldn't save that.")).toBe(
      "This session is view only. Changes are disabled.",
    );
  });

  it("is over once its time has passed", () => {
    openView("carol", new Date(Date.now() - 1_000));
    expect(selfUserId("me")).toBe("me");
    expect(liveUpdatesOrgId("org-1")).toBe("org-1");
  });
});
