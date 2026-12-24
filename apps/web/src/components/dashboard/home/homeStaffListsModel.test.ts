import { describe, expect, it } from "vitest";
import { buildHomeStaffLists } from "./homeStaffListsModel";

const own = (overrides: Record<string, unknown>) => ({
  id: "r1",
  type: "swap" as const,
  status: "open",
  requesterEmpId: "me",
  requesterShiftDate: "2026-12-11",
  targetName: "Dana K.",
  shiftLabel: "Day Shift",
  ...overrides,
});

function lists(input: Partial<Parameters<typeof buildHomeStaffLists>[0]> = {}) {
  return buildHomeStaffLists({
    viewerId: "me",
    open: [],
    asks: [],
    own: [],
    ...input,
  });
}

describe("buildHomeStaffLists", () => {
  it("lists open shifts by date and time with what to know", () => {
    const result = lists({
      open: [
        {
          key: "b",
          dateKey: "2026-12-05",
          title: "Night Shift",
          time: "11:00 PM - 7:00 AM",
          detail: "Memory Care",
          sortTime: "23:00",
          payload: 2,
        },
        {
          key: "a",
          dateKey: "2026-12-03",
          title: "Evening Shift",
          time: "3:00 PM - 11:00 PM",
          detail: null,
          sortTime: "15:00",
          payload: 1,
        },
      ],
    });
    expect(result.open.map((row) => [row.title, row.meta])).toEqual([
      ["Thu, Dec 3 · Evening Shift", "3:00 PM - 11:00 PM"],
      ["Sat, Dec 5 · Night Shift", "11:00 PM - 7:00 AM · Memory Care"],
    ]);
    expect(result.open[0].kind === "open" && result.open[0].payload).toBe(1);
  });

  it("keeps what teammates ask of you apart from your own requests, for the top of the page", () => {
    const result = lists({
      asks: [
        {
          key: "ask",
          dateKey: "2026-12-09",
          requesterName: "Jordan Lee",
          requester: { id: "emp-jordan", avatarColor: 4 },
          type: "swap",
          shiftLabel: "Day Shift",
          time: "7:00 AM - 3:00 PM",
          payload: "x",
        },
        {
          key: "cover",
          dateKey: "2026-12-08",
          requesterName: "Maria S.",
          requester: { id: "emp-maria" },
          type: "pickup",
          shiftLabel: "Evening Shift",
          time: null,
          payload: "y",
        },
      ],
      own: [own({})],
    });
    expect(result.asks.map((row) => row.title)).toEqual([
      "Maria S. asks you to cover",
      "Jordan Lee asks to swap",
    ]);
    expect(result.asks[1]).toMatchObject({
      person: { id: "emp-jordan", avatarColor: 4 },
      personName: "Jordan Lee",
    });
    expect(result.asks[1].meta).toBe("Wed, Dec 9 · Day Shift · 7:00 AM - 3:00 PM");
    expect(result.requests.map((row) => row.title)).toEqual(["Swap Fri, Dec 11 · Day Shift"]);
  });

  it("gives both shifts of a swap, each with its day, and leaves out a call-off's open shift", () => {
    const swap = "Night Shift on Sat, Dec 5 for your Day Shift on Thu, Dec 3";
    const result = lists({
      asks: [
        {
          key: "ask",
          dateKey: "2026-12-03",
          requesterName: "Jordan Lee",
          requester: { id: "emp-jordan" },
          type: "swap",
          shiftLabel: "Night Shift",
          time: null,
          swap,
          payload: "x",
        },
      ],
      own: [
        own({ swapFor: "Night Shift on Sat, Dec 5" }),
        own({ id: "r2", status: "pending_approval", swapFor: "Night Shift on Sat, Dec 5" }),
        own({ id: "left", type: "pickup", targetName: null, parentRequestId: "call-off" }),
      ],
    });
    expect(result.asks[0].meta).toBe(swap);
    expect(result.requests.map((row) => row.meta)).toEqual([
      "For their Night Shift on Sat, Dec 5",
      "For Dana K.'s Night Shift on Sat, Dec 5",
    ]);
  });

  it("calls asking a teammate to cover what it is, not giving the shift away", () => {
    const result = lists({ own: [own({ type: "pickup", absenceTypeId: 4 })] });
    expect(result.requests[0]).toMatchObject({
      title: expect.stringMatching(/^Ask to cover /),
      pill: { label: "Waiting for Dana K." },
    });
  });

  it("says who each of your requests waits on", () => {
    const result = lists({
      own: [
        own({}),
        own({ id: "r2", status: "pending_approval", requesterShiftDate: "2026-12-12" }),
        own({ id: "r3", type: "pickup", targetName: null, requesterShiftDate: "2026-12-13" }),
        own({ id: "r4", type: "calloff", targetName: null, requesterShiftDate: "2026-12-14" }),
        own({
          id: "r7",
          type: "pickup",
          status: "pending_approval",
          targetName: null,
          requesterShiftDate: "2026-12-15",
        }),
        own({ id: "r5", status: "approved" }),
        own({ id: "r6", requesterEmpId: "someone-else" }),
      ],
    });
    expect(
      result.requests.map((row) =>
        row.kind === "mine" ? [row.title, row.meta, row.pill.label, row.pill.tone] : null,
      ),
    ).toEqual([
      ["Swap Fri, Dec 11 · Day Shift", "", "Waiting for Dana K.", "quiet"],
      ["Swap Sat, Dec 12 · Day Shift", "With Dana K.", "Waiting for a manager", "amber"],
      ["Give away Sun, Dec 13 · Day Shift", "", "Waiting for someone to pick it up", "quiet"],
      ["Call off Mon, Dec 14 · Day Shift", "", "Waiting for a manager", "amber"],
      ["Pick up Tue, Dec 15 · Day Shift", "", "Waiting for a manager", "amber"],
    ]);
  });
});
