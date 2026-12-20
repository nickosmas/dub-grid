import { describe, expect, it } from "vitest";
import { USER_SESSION_ACTIVE_WINDOW_MS } from "@/features/account/server/sessions";
import { ACTIVE_SESSION_WINDOW_HOURS } from "@/features/gridmaster/gridmaster-hints";

describe("session status hints", () => {
  it("state the same Active window the server uses", () => {
    expect(USER_SESSION_ACTIVE_WINDOW_MS).toBe(ACTIVE_SESSION_WINDOW_HOURS * 60 * 60 * 1000);
  });
});
