import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ActivityTable, type ActivityTableEntry } from "@/components/activity/ActivityTable";
import { ActivityDetailsDialog, ActivityItemDialog } from "@/components/activity/ActivityLogParts";
import { groupActivityEntries, isActivityGroup } from "@/lib/audit/grouping";
import { describeShiftChange } from "@dubgrid/schedule-core";
import { groupByDay } from "@/lib/activity-log-utils";

const NEW_YORK = "America/New_York";

function entry(overrides: Partial<ActivityTableEntry> & { id: string }): ActivityTableEntry {
  return {
    orgId: "org-1",
    orgName: "Calm Haven",
    actorId: "admin-1",
    actorEmail: "alex@example.com",
    actorName: "Alex Admin",
    action: "role.changed",
    resourceType: "organization_membership",
    resourceId: "user-1",
    targetLabel: "Sam Rivera",
    targetEmail: "sam@example.com",
    details: { fromRole: "user", toRole: "admin" },
    createdAt: "2026-09-06T14:00:00.000Z",
    ...overrides,
  };
}

function renderTable(
  entries: ActivityTableEntry[],
  props: Partial<React.ComponentProps<typeof ActivityTable>> = {},
) {
  const onSelect = vi.fn();
  render(
    <ActivityTable
      groups={groupByDay(entries, { timeZone: NEW_YORK, todayDate: "2026-09-06" })}
      timeZone={NEW_YORK}
      onSelect={onSelect}
      {...props}
    />,
  );
  return { onSelect };
}

describe("ActivityTable", () => {
  it("shows Time, Activity and By, with no Affected column", () => {
    renderTable([entry({ id: "a" })]);

    const table = screen.getByRole("table");
    for (const name of ["Time", "Activity", "By"]) {
      expect(within(table).getByRole("columnheader", { name })).toBeInTheDocument();
    }
    expect(within(table).queryByRole("columnheader", { name: "Affected" })).toBeNull();
    expect(within(table).queryByRole("columnheader", { name: "Organization" })).toBeNull();
    expect(table.closest("[data-settings-table-layout]")).toHaveAttribute(
      "data-settings-table-layout",
      "available",
    );
  });

  it("adds Organization and High risk tags for the platform-wide log", () => {
    renderTable([entry({ id: "a", action: "billing.policy_updated", details: {} })], {
      showOrganization: true,
    });

    expect(screen.getByRole("columnheader", { name: "Organization" })).toBeInTheDocument();
    expect(screen.getByText("High risk")).toBeInTheDocument();
  });

  it("leaves the tag off a list already filtered to high risk", () => {
    renderTable([entry({ id: "a", action: "billing.policy_updated", details: {} })], {
      showOrganization: true,
      highRiskOnly: true,
    });

    expect(screen.queryByText("High risk")).toBeNull();
  });

  it("heads each day with its label and event count", () => {
    renderTable([
      entry({ id: "a", createdAt: "2026-09-06T14:00:00.000Z" }),
      entry({ id: "b", createdAt: "2026-09-06T15:00:00.000Z" }),
      entry({ id: "c", createdAt: "2026-09-02T15:00:00.000Z" }),
    ]);

    expect(screen.getByText("Today")).toBeInTheDocument();
    expect(screen.getByText("2 events")).toBeInTheDocument();
    expect(screen.getByText("Wednesday, September 2, 2026")).toBeInTheDocument();
    expect(screen.getByText("1 event")).toBeInTheDocument();
  });

  it("shows the clock time in the organization's zone", () => {
    renderTable([entry({ id: "a", createdAt: "2026-09-06T14:00:00.000Z" })]);

    expect(screen.getByText("10:00 AM")).toBeInTheDocument();
  });

  it("makes each row the control that opens its details", async () => {
    const user = userEvent.setup();
    const { onSelect } = renderTable([entry({ id: "a" })]);

    const row = screen.getByRole("row", { name: /Open details/ });
    await user.click(row);
    expect(onSelect).toHaveBeenCalledTimes(1);

    row.focus();
    await user.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledTimes(2);

    await user.keyboard(" ");
    expect(onSelect).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole("button", { name: "View details" })).toBeNull();
  });

  it("reads the headline with no category label, and the change under it", () => {
    renderTable([entry({ id: "a" })]);

    const row = screen.getByRole("row", { name: /Open details/ });
    expect(within(row).queryByText("Access & roles")).toBeNull();
    expect(within(row).getByText("Changed Sam Rivera's role to Admin")).toBeInTheDocument();
    expect(within(row).getByText("Admin").tagName).toBe("MARK");
  });

  it("folds the time and By under the headline for narrow screens", () => {
    renderTable([entry({ id: "a" })]);

    expect(screen.getByText("10:00 AM · Alex Admin")).toHaveClass("dg-activity-narrow-meta");
  });
});

describe("ActivityDetailsDialog", () => {
  it("keeps a correction's reason beside its Before and After", () => {
    const day = {
      kind: "shift" as const,
      key: "1:10",
      shiftName: "Day Shift",
      jobName: "Supervisor",
      focusAreaName: null,
      start: "07:00",
      end: "15:00",
    };
    render(
      <ActivityDetailsDialog
        entry={entry({
          id: "a",
          action: "shift.corrected",
          resourceType: "shift",
          details: { reason: "Called off" },
          shiftChange: describeShiftChange(
            { items: [day] },
            { items: [{ ...day, start: "07:00", end: "11:00" }] },
            { date: "2026-09-05" },
          ),
        })}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText("Reason")).toBeInTheDocument();
    expect(screen.getByText("Called off")).toBeInTheDocument();
  });

  it("times the event in the organization's zone", () => {
    render(
      <ActivityDetailsDialog
        entry={entry({ id: "a", createdAt: "2026-09-06T14:00:00.000Z" })}
        onClose={vi.fn()}
        timeZone={NEW_YORK}
      />,
    );

    expect(screen.getByText(/^Sep 6, 2026, 10:00 AM EDT · By/)).toBeInTheDocument();
  });

  it("names the organization only when asked", () => {
    const { unmount } = render(
      <ActivityDetailsDialog entry={entry({ id: "a" })} onClose={vi.fn()} />,
    );
    expect(screen.queryByText(/^Calm Haven ·/)).toBeNull();
    unmount();

    render(<ActivityDetailsDialog entry={entry({ id: "a" })} onClose={vi.fn()} showOrganization />);
    expect(screen.getByText(/^Calm Haven ·/)).toBeInTheDocument();
  });

  it("calls a platform-level event platform-wide", () => {
    render(
      <ActivityDetailsDialog
        entry={entry({ id: "a", orgId: null, orgName: null })}
        onClose={vi.fn()}
        showOrganization
      />,
    );

    expect(screen.getByText(/^Platform-wide ·/)).toBeInTheDocument();
  });
});

describe("grouped runs", () => {
  const run = ["Ana Torres", "Leo Grant", "Ana Torres"].map((name, index) =>
    entry({
      id: `run-${index}`,
      action: "shift.created",
      resourceType: "shift",
      resourceId: `employee-${name.split(" ")[0].toLowerCase()}:2026-11-0${index + 3}`,
      targetLabel: name,
      targetEmail: null,
      details: {},
      shiftChange: describeShiftChange(
        { items: [] },
        {
          items: [
            {
              kind: "shift" as const,
              key: `k${index}`,
              shiftName: "Day Shift",
              jobName: "Supervisor",
              focusAreaName: null,
              start: "07:00",
              end: "15:00",
            },
          ],
        },
        { date: `2026-11-0${index + 3}` },
      ),
      createdAt: `2026-09-06T14:0${3 - index}:00.000Z`,
    }),
  );

  it("shows a run of shift edits as one row naming its days", () => {
    const items = groupActivityEntries(run);
    render(
      <ActivityTable
        groups={groupByDay(items, { timeZone: NEW_YORK, todayDate: "2026-09-06" })}
        timeZone={NEW_YORK}
        onSelect={vi.fn()}
      />,
    );

    const rows = screen.getAllByRole("row", { name: /Open details/ });
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText("10:01 - 10:03 AM")).toBeInTheDocument();
  });

  it("lists each person's days in one scroll, with no accordion", () => {
    const [group] = groupActivityEntries(run);
    if (!isActivityGroup(group)) throw new Error("expected a group");
    render(<ActivityItemDialog item={group} onClose={vi.fn()} timeZone={NEW_YORK} />);

    expect(screen.queryByRole("button", { expanded: false })).toBeNull();
    expect(screen.getByRole("heading", { level: 3, name: "Ana Torres" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Leo Grant" })).toBeInTheDocument();
  });
});

describe("a bulk change in the popup", () => {
  const names = ["Ana Torres", "Leo Grant", "Mia Chen", "Raj Patel", "Zoe Park"];
  const bulk = names.flatMap((name, person) =>
    [3, 4, 5, 6].map((day, index) =>
      entry({
        id: `bulk-${person}-${day}`,
        action: "shift.created",
        resourceType: "shift",
        resourceId: `employee-${name.split(" ")[0].toLowerCase()}:2026-11-0${day}`,
        targetLabel: name,
        targetEmail: null,
        details: {},
        shiftChange: describeShiftChange(
          { items: [] },
          {
            items: [
              {
                kind: "shift" as const,
                key: `k${person}-${day}`,
                shiftName: "Day Shift",
                jobName: "Supervisor",
                focusAreaName: null,
                start: "07:00",
                end: "15:00",
              },
            ],
          },
          { date: `2026-11-0${day}` },
        ),
        createdAt: `2026-09-06T14:00:${String(59 - person * 4 - index).padStart(2, "0")}.000Z`,
      }),
    ),
  );

  function openBulk() {
    const [group] = groupActivityEntries(bulk);
    if (!isActivityGroup(group)) throw new Error("expected a group");
    render(<ActivityItemDialog item={group} onClose={vi.fn()} timeZone={NEW_YORK} />);
  }

  it("folds each person, then each of their days, until opened", async () => {
    const user = userEvent.setup();
    openBulk();

    const people = screen.getAllByRole("button", { expanded: false });
    expect(people).toHaveLength(names.length);
    expect(people[0]).toHaveTextContent("Ana Torres");
    expect(people[0]).toHaveTextContent("4 days added");
    expect(screen.queryByText("Sun, Nov 3")).toBeNull();

    await user.click(people[0]);
    expect(people[0]).toHaveAttribute("aria-expanded", "true");
    const days = screen.getAllByRole("button", { name: /Nov \d/ });
    expect(days).toHaveLength(4);
    expect(days[0]).toHaveAttribute("aria-expanded", "false");
    expect(days[0]).toHaveTextContent("Day Shift · Supervisor");
    expect(screen.queryByText("7:00 AM - 3:00 PM (8 hrs)", { exact: false })).toBeNull();

    await user.click(days[0]);
    expect(days[0]).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("7:00 AM - 3:00 PM (8 hrs)", { exact: false })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { expanded: false })).toHaveLength(names.length - 1 + 3);
  });
});
