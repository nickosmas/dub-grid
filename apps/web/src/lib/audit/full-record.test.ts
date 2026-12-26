import { describe, expect, it } from "vitest";
import { recordedDetails, recordFacts } from "./full-record";

const entry = {
  id: 7,
  orgId: "org-1",
  orgName: "Calm Haven",
  actorId: "actor-1",
  actorEmail: "dana@example.test",
  actorName: "Dana Ruiz",
  action: "employee.updated",
  resourceType: "employee",
  resourceId: "emp-1",
  targetLabel: "Alex Rivera",
  targetEmail: null,
  details: {},
  createdAt: "2026-12-09T17:00:05Z",
};

function valueOf(rows: Array<{ label: string; value: string }>, label: string) {
  return rows.find((row) => row.label === label)?.value;
}

describe("recordFacts", () => {
  it("gives the exact time, the ids, the address and the device", () => {
    const rows = recordFacts(
      {
        ...entry,
        origin: { ipAddress: "203.0.113.7", userAgent: "okhttp/4.9", impersonation: null },
      },
      "America/New_York",
    );
    expect(valueOf(rows, "Time")).toBe(
      "Dec 9, 2026, 12:00:05 PM EST (Dec 9, 2026, 5:00:05 PM UTC)",
    );
    expect(valueOf(rows, "Done by")).toBe("Dana Ruiz · dana@example.test · actor-1");
    expect(valueOf(rows, "Record")).toBe("employee · emp-1");
    expect(valueOf(rows, "IP address")).toBe("203.0.113.7");
    expect(valueOf(rows, "Device")).toBe("Android app");
    expect(valueOf(rows, "Browser details")).toBe("okhttp/4.9");
    expect(valueOf(rows, "Entry")).toBe("7");
  });

  it("says an address was not recorded, and names an impersonation", () => {
    const rows = recordFacts(
      {
        ...entry,
        origin: {
          ipAddress: null,
          userAgent: null,
          impersonation: {
            sessionId: "s-1",
            reason: "Ticket 42",
            startedAt: null,
            targetName: "Alex Rivera",
          },
        },
      },
      null,
    );
    expect(valueOf(rows, "IP address")).toBe("Not recorded");
    expect(valueOf(rows, "Signed in as")).toBe("Alex Rivera");
    expect(valueOf(rows, "Impersonation reason")).toBe("Ticket 42");
  });
});

describe("recordedDetails", () => {
  it("keeps every nested value and id, and leaves out hashes", () => {
    const rows = recordedDetails({
      requestId: "r-1",
      from: { phone: "" },
      changes: [{ to: "admin" }],
      areas: [1, 2],
      sessionHash: "abc",
    });
    expect(rows.map((row) => row.value)).toEqual(["r-1", "None", "admin", "1, 2"]);
    expect(rows[2].label).toContain(" › 1 › ");
  });
});
