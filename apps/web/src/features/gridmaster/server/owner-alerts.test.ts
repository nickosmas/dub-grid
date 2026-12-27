// @vitest-environment node
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { alertOwnersOfTeamEvent, describeTeamEvent } from "./owner-alerts";

const { sendNotification, tasks } = vi.hoisted(() => ({
  sendNotification: vi.fn(),
  tasks: [] as (() => Promise<void>)[],
}));
vi.mock("@/features/notifications/server/sender", () => ({ sendNotification }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => tasks.push(task) }));
vi.mock("@/lib/logger", () => ({ default: { error: vi.fn() } }));

const owners = (result: unknown) =>
  ({
    from: () => ({ select: () => ({ eq: () => ({ is: async () => result }) }) }),
  }) as unknown as SupabaseClient;
const added = {
  action: "gridmaster_team.added",
  actor: { email: "ada@example.com" },
  details: { targetEmail: "sam@example.com", toRole: "support, billing" },
};

describe("Owner alerts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tasks.length = 0;
  });

  it("says who changed whose access, and to what", () => {
    expect(describeTeamEvent(added)).toBe(
      "ada@example.com added sam@example.com to the team as Support, Billing.",
    );
    expect(describeTeamEvent({ ...added, action: "org.updated" })).toBeNull();
  });

  it("tells every Owner after the response, including the one who did it", async () => {
    alertOwnersOfTeamEvent(
      owners({ data: [{ user_id: "o-1" }, { user_id: "o-2" }], error: null }),
      added,
    );
    expect(sendNotification).not.toHaveBeenCalled();
    await tasks[0]!();
    expect(sendNotification.mock.calls.map((call) => call[0])).toEqual(["o-1", "o-2"]);
  });

  it("never fails the change it describes", async () => {
    alertOwnersOfTeamEvent(owners({ data: null, error: new Error("down") }), added);
    await expect(tasks[0]!()).resolves.toBeUndefined();
    alertOwnersOfTeamEvent(owners({}), { ...added, action: "org.updated" });
    expect(tasks).toHaveLength(1);
  });
});
